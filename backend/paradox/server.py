"""WebSocket server: one session per connected UI."""

from __future__ import annotations

import asyncio
import json
import logging
import re
import threading
import time
from typing import Any

import websockets
from websockets.asyncio.server import ServerConnection, serve

from . import memory, news, protocol, telemetry
from .computer import files, media
from .agent import Controller
from .config import CONFIG
from .models import ModelClient, ModelUnavailable, create_model
from .permissions import Permissions
from .tools import Registry, Tool, build_registry
from .voice import tts

log = logging.getLogger("paradox.server")

NO_MODEL_HINT = (
    "Set one of ANTHROPIC_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY in backend/.env "
    "and restart the agent."
)


def _after_wake_word(text: str, wake_word: str) -> str | None:
    """The command spoken after the wake word, or None if it was never said.

    "" means the user said only the wake word: whatever they say next is the
    command (see `_wake_command`).
    """
    if not text or not wake_word:
        return None
    match = re.search(rf"\b{re.escape(wake_word)}\b", text, re.IGNORECASE)
    if not match:
        return None
    return text[match.end():].strip(" ,.!:;-—")


# After "Paradox" on its own, what is said within this many seconds is for us.
WAKE_FOLLOW_UP = 8.0


class Session:
    """Everything one connected UI owns: history, policy, the running task."""

    def __init__(self, ws: ServerConnection, model: ModelClient | None, registry: Registry) -> None:
        self.ws = ws
        self.model = model
        self.registry = registry
        self.permissions = Permissions()
        self.history: list[dict[str, Any]] = []
        self.current_task: protocol.Task | None = None
        self.outbox: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
        self.task_handle: asyncio.Task[None] | None = None
        self.pending_confirmations: dict[str, asyncio.Future[bool]] = {}
        # Voice: one transcription session per utterance — fed while the user
        # holds the key, or while the UI is auto-segmenting speech for the
        # always-listening mode. See open_session in voice/stt.py.
        self.voice_session: Any = None
        self.voice_wake_mode = False
        # Always-listening reports "no speech-to-text" once, not per utterance.
        self._wake_warned = False
        self._voice_jobs: set[asyncio.Task[None]] = set()
        # Always-listening: when the utterance being recorded began, the one
        # being transcribed before it, and until when a sentence without the
        # wake word still counts because the wake word was just said alone.
        self._wake_began = 0.0
        self._wake_last: asyncio.Task[None] | None = None
        self._wake_open_until = 0.0
        self.speak_replies = True
        self.wake_word = "paradox"
        self.controller = Controller(self)

    # ------------------------------------------------------------ outbound --

    def send(self, event: dict[str, Any]) -> None:
        """Queue an event. One writer drains the queue, so ordering holds."""
        self.outbox.put_nowait(event)

    async def telemetry_loop(self, every: float = 2.0) -> None:
        """Real CPU/memory/disk/network for the monitor panel."""
        while True:
            try:
                self.send(protocol.system_stats(telemetry.sample()))
            except Exception:  # noqa: BLE001 - telemetry must never kill a session
                log.debug("telemetry sample failed", exc_info=True)
            await asyncio.sleep(every)

    async def media_loop(self, every: float = 1.5) -> None:
        """What is playing, for the now-playing bar. Silent when nothing is.

        Album art is a couple of hundred KB, so it is only sent when the track
        actually changes; the UI keeps the last one while the key matches.
        """
        sent_art_for: str | None = None
        was_playing = False
        while True:
            try:
                state = await media.now_playing()
                if state is None:
                    if was_playing:
                        self.send(protocol.now_playing(None))
                        was_playing = False
                        sent_art_for = None
                else:
                    key = f"{state['title']}␟{state['artist']}"
                    state["key"] = key
                    if key == sent_art_for:
                        state["art"] = None
                    else:
                        sent_art_for = key
                    self.send(protocol.now_playing(state))
                    was_playing = True
            except Exception:  # noqa: BLE001 - the music must never kill a session
                log.debug("media poll failed", exc_info=True)
            await asyncio.sleep(every)

    async def headlines_loop(self, every: float = 900.0) -> None:
        """Real RSS for the headlines panel; silent when the feeds are down."""
        while True:
            try:
                items = await asyncio.to_thread(news.headlines)
                self.send(protocol.headlines([h.as_json() for h in items]))
            except Exception:  # noqa: BLE001 - news must never kill a session
                log.debug("headline fetch failed", exc_info=True)
            await asyncio.sleep(every)

    async def writer(self) -> None:
        while True:
            event = await self.outbox.get()
            try:
                await self.ws.send(json.dumps(event))
            except websockets.exceptions.ConnectionClosed:
                return

    # ------------------------------------------------------- confirmations --

    async def ask_confirmation(self, tool: Tool, args: dict[str, Any], category: str) -> bool:
        request_id = protocol.uid("req")
        tier = self.permissions.tier_for(category)

        if tool.confirm:
            title, detail, params = tool.confirm(args)
        else:
            title = f"Run {tool.name.replace('_', ' ')}?"
            detail = ""
            params = {k: str(v) for k, v in args.items() if v is not None}

        future: asyncio.Future[bool] = asyncio.get_running_loop().create_future()
        self.pending_confirmations[request_id] = future
        self.send(protocol.confirm_request(request_id, tier, category, title, detail,
                                           tool.name, params))
        try:
            return await future
        except asyncio.CancelledError:
            self.send(protocol.confirm_resolved(request_id))
            raise
        finally:
            self.pending_confirmations.pop(request_id, None)

    # -------------------------------------------------------------- inbound --

    async def handle(self, raw: str) -> None:
        try:
            event = json.loads(raw)
        except ValueError:  # bad JSON, or a binary frame that is not UTF-8
            log.warning("dropped malformed frame")
            return
        if not isinstance(event, dict):  # valid JSON, but not an event
            log.warning("dropped a frame that is not an object")
            return

        kind = event.get("type")

        if kind == "prompt":
            await self._on_prompt(event)
        elif kind == "cancel":
            self._on_cancel()
        elif kind == "confirm.response":
            self._on_confirm(event)
        elif kind == "settings.update":
            settings = event.get("settings") or {}
            self.permissions.update_from_settings(settings)
            voice_settings = settings.get("voice") or {}
            self.speak_replies = bool(voice_settings.get("speakReplies", True))
            self.wake_word = str(voice_settings.get("wakeWord") or "paradox").strip().lower() or "paradox"
            log.info("settings applied from the UI")
        elif kind in ("voice.start", "voice.audio", "voice.stop"):
            await self._on_voice(kind, event)
        elif kind == "media.control":
            await self._on_media(event)
        elif kind == "media.seek":
            await self._on_media_seek(event)
        elif kind == "memory.forget":
            self._forget(event)
        elif kind == "memory.clear":
            memory.clear(event.get("kind"))
            self.send_memory()
        elif kind == "ping":
            ping_id = event.get("id")
            if isinstance(ping_id, str) and ping_id:
                self.send(protocol.pong(ping_id))
        else:
            log.warning("unknown client event: %s", kind)

    async def _on_media(self, event: dict[str, Any]) -> None:
        """Transport buttons in the UI, driving the real media session."""
        action = (event.get("action") or "").strip()
        if action not in {"play", "pause", "toggle", "next", "previous", "stop"}:
            log.warning("unknown media action: %s", action)
            return
        try:
            await media.control(action)
        except Exception:  # noqa: BLE001
            log.debug("media control failed", exc_info=True)
            return
        await self._report_media_soon()

    async def _on_media_seek(self, event: dict[str, Any]) -> None:
        """Scrubbing the timeline in the UI — jump the real session there."""
        position = event.get("positionSeconds")
        if not isinstance(position, (int, float)):
            log.warning("media.seek without a positionSeconds")
            return
        try:
            await media.seek(float(position))
        except Exception:  # noqa: BLE001
            log.debug("media seek failed", exc_info=True)
            return
        await self._report_media_soon()

    async def _report_media_soon(self) -> None:
        """Report the new state without waiting for the next poll."""
        await asyncio.sleep(0.25)
        try:
            state = await media.now_playing()
            if state is not None:
                state["key"] = f"{state['title']}␟{state['artist']}"
            self.send(protocol.now_playing(state))
        except Exception:  # noqa: BLE001
            log.debug("media re-read failed", exc_info=True)

    async def _on_prompt(self, event: dict[str, Any]) -> None:
        text = (event.get("text") or "").strip()
        if not text:
            return

        if self.model is None:
            self.send(protocol.error(
                "No model is configured, so I cannot work out how to do that. "
                f"{NO_MODEL_HINT}"
            ))
            return

        tts.stop()  # they have moved on from the reply still being read out

        # A new instruction supersedes whatever is running (spec: "Open Spotify instead").
        if self.task_handle and not self.task_handle.done():
            self.task_handle.cancel()
            try:
                await self.task_handle
            except (asyncio.CancelledError, Exception):  # noqa: BLE001
                pass

        self.task_handle = asyncio.create_task(self.controller.handle(text))

    def _on_cancel(self) -> None:
        tts.stop()
        for future in self.pending_confirmations.values():
            if not future.done():
                future.set_result(False)
        if self.task_handle and not self.task_handle.done():
            self.task_handle.cancel()

    def _on_confirm(self, event: dict[str, Any]) -> None:
        request_id = event.get("requestId")
        approved = bool(event.get("approved"))
        future = self.pending_confirmations.get(str(request_id))
        if future and not future.done():
            future.set_result(approved)
        if approved and event.get("remember"):
            log.info("user chose to stop being asked about %s", request_id)

    # ---------------------------------------------------------------- voice --

    async def _on_voice(self, kind: str, event: dict[str, Any]) -> None:
        from .voice import stt

        if kind == "voice.start":
            if self.voice_session is not None:  # a stop that never arrived
                self.voice_session.abort()
            self.voice_wake_mode = bool(event.get("wake"))
            self._wake_began = time.monotonic()
            # Opens the transcription session right away. With Google Cloud
            # audio is transcribed as it arrives, so most of the work is done
            # by the time the user finishes talking; with Gemini it is
            # buffered and sent in one go on voice.stop.
            try:
                self.voice_session = stt.open_session(
                    str(event.get("format") or "webm"),
                    int(event.get("sampleRate") or 48000),
                )
            except Exception:  # noqa: BLE001 - reported on voice.stop as "not configured"
                log.warning("could not open a speech-to-text session", exc_info=True)
                self.voice_session = None
            self.send(protocol.voice_state("listening"))
            return

        if kind == "voice.audio":
            chunk = event.get("chunk")
            if isinstance(chunk, str) and self.voice_session is not None:
                import base64

                self.voice_session.push(base64.b64decode(chunk))
            return

        # voice.stop
        session, self.voice_session = self.voice_session, None
        wake_mode = self.voice_wake_mode or bool(event.get("wake"))

        if event.get("discard"):
            # Always-listening cut an utterance short because the agent began
            # talking or working — half a sentence is not a command.
            if session is not None:
                session.abort()
            self.send(protocol.voice_state("off"))
            return

        if session is None:
            self.send(protocol.voice_state("off"))
            # Always-listening runs this on every utterance it hears — an
            # error every time would be noise, so it says so once per
            # connection; push-to-talk (a deliberate recording) always does.
            if not wake_mode or not self._wake_warned:
                self._wake_warned = self._wake_warned or wake_mode
                self.send(protocol.error(stt.not_configured_message() + " Nothing was sent."))
            return

        # The loudest level the browser measured while recording, 0-1. Near
        # zero means a muted or wrong input device, not a quiet speaker — and
        # a transcriber handed pure silence can "hear" words in it anyway.
        peak = event.get("peak")
        if isinstance(peak, (int, float)) and peak < stt.SILENCE_PEAK:
            session.abort()
            self.send(protocol.voice_state("off"))
            if not wake_mode:
                self.send(protocol.error(
                    "The microphone only picked up silence, so nothing was sent. Check it is not "
                    "muted and that the right input device is selected in Windows sound settings."
                ))
            return

        # Off the read loop: transcription takes seconds, and while it runs
        # this connection must still hear Stop, approvals and pings.
        if wake_mode:
            job = asyncio.create_task(self._finish_voice(
                session, True, began=self._wake_began, ended=time.monotonic(),
                previous=self._wake_last))
            self._wake_last = job
        else:
            job = asyncio.create_task(self._finish_voice(session, False))
        self._voice_jobs.add(job)
        job.add_done_callback(self._voice_jobs.discard)

    def _wake_command(self, text: str, began: float, ended: float) -> str | None:
        """What an always-listening utterance asks for, or None to ignore it.

        People say "Paradox", wait to see whether it is listening, and only then
        ask. The pause ends the utterance, so the name and the question arrive
        separately; without this both were dropped and nothing ever answered.
        """
        command = _after_wake_word(text, self.wake_word)
        if command is None and text and began <= self._wake_open_until:
            command = text
        if command is not None:  # a cough or background talk leaves it as it was
            self._wake_open_until = 0.0 if command else ended + WAKE_FOLLOW_UP
        return command or None

    async def _finish_voice(
        self, session: Any, wake_mode: bool, *, began: float = 0.0, ended: float = 0.0,
        previous: asyncio.Task[None] | None = None,
    ) -> None:
        self.send(protocol.voice_state("transcribing"))
        try:
            result = await asyncio.to_thread(session.finish)
        except Exception as exc:  # noqa: BLE001
            self.send(protocol.voice_state("off"))
            log.warning("transcription failed: %s", exc)
            if not wake_mode:
                self.send(protocol.error(f"Could not transcribe that: {exc}"))
            return

        self.send(protocol.voice_state("off"))
        text = result.text.strip()

        if wake_mode:
            # Always-listening: every utterance gets transcribed, but only
            # the part after the wake word is ever acted on — ambient speech
            # that never says "paradox" is dropped here, silently. A later
            # utterance can be transcribed first, so take them in order.
            if previous is not None and not previous.done():
                await asyncio.wait({previous})
            command = self._wake_command(text, began, ended)
            if not command:
                return
            log.info("wake word heard, transcribed %.1fs of audio: %r",
                      result.seconds_of_audio, command[:80])
            self.send(protocol.transcript(command))
            await self._on_prompt({"text": command, "source": "voice"})
            return

        if not text:
            self.send(protocol.error("I heard the microphone but no words came through."))
            return

        log.info("transcribed %.1fs of audio: %r", result.seconds_of_audio, text[:80])
        self.send(protocol.transcript(text))
        await self._on_prompt({"text": text, "source": "voice"})

    # --------------------------------------------------------------- memory --

    def send_memory(self) -> None:
        try:
            facts = [f.as_json() for f in memory.recall(limit=100)]
            self.send(protocol.memory_list(facts, memory.stats()))
        except Exception:  # noqa: BLE001 - memory must never break a session
            log.debug("could not read memory", exc_info=True)

    def _forget(self, event: dict[str, Any]) -> None:
        fact_id = event.get("id")
        try:
            memory.forget(fact_id=int(fact_id)) if fact_id is not None else None
        except Exception:  # noqa: BLE001
            log.debug("forget failed", exc_info=True)
        self.send_memory()


# ------------------------------------------------------------------ server --


def capabilities(registry: Registry, model: ModelClient | None) -> list[str]:
    """What is actually wired up. Not aspirational."""
    from .computer import browser, ocr, uia
    from .voice import stt, tts

    caps = ["windows", "files", "clipboard", "screen", "input"]
    if uia.AVAILABLE:
        caps.append("ui-automation")
    if ocr.AVAILABLE:
        caps.append("ocr")
    caps.append("browser-cdp")
    caps.append("whatsapp")
    if stt.available():
        caps.append("speech-to-text")
    if any(tts.available().values()):
        caps.append("text-to-speech")
    caps.append("memory")
    caps.append(f"{len(registry)} tools")
    caps.append(model.name if model else "no model")
    if model:
        caps.append("model-ready")
    return caps


def agent_config(model: ModelClient | None) -> dict[str, Any]:
    """What the agent is actually running with — shown read-only in Settings."""
    from .voice import stt, tts

    stt_info = stt.info()
    provider, _, model_name = (model.name if model else "none:").partition(":")
    return {
        "provider": provider,
        "model": model_name or None,
        "stt": stt_info["provider"],
        "sttModel": stt_info["model"] if stt_info["available"] else None,
        "tts": tts.active_provider() or "none",
    }


async def connection(ws: ServerConnection, model: ModelClient | None, registry: Registry) -> None:
    peer = ws.remote_address
    log.info("UI connected from %s", peer)
    session = Session(ws, model, registry)
    writer = asyncio.create_task(session.writer())
    stats = asyncio.create_task(session.telemetry_loop())
    feed = asyncio.create_task(session.headlines_loop())
    songs = asyncio.create_task(session.media_loop())

    session.send(protocol.hello(capabilities(registry, model), agent_config(model)))
    session.send_memory()
    if model is None:
        session.send(protocol.error(
            "Connected, but no model is configured — I can see the computer but cannot decide "
            f"anything. {NO_MODEL_HINT}"
        ))

    try:
        async for raw in ws:
            try:
                await session.handle(raw)
            except Exception:  # noqa: BLE001 - one bad frame must not end the session
                log.exception("could not handle a frame; carrying on")
    except websockets.exceptions.ConnectionClosed:
        pass
    finally:
        log.info("UI disconnected")
        if session.task_handle and not session.task_handle.done():
            session.task_handle.cancel()
        for job in list(session._voice_jobs):
            job.cancel()
        if session.voice_session is not None:
            session.voice_session.abort()
        writer.cancel()
        stats.cancel()
        songs.cancel()
        feed.cancel()


async def run() -> None:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s  %(levelname)-7s %(name)s  %(message)s",
        datefmt="%H:%M:%S",
    )
    CONFIG.ensure_dirs()

    registry = build_registry()

    model: ModelClient | None
    try:
        model = create_model()
        log.info("model: %s", model.name)
    except ModelUnavailable as exc:
        model = None
        log.warning("%s", exc)

    # Only once the model client exists: loading the speech model on another
    # thread while the Anthropic SDK is still importing races their native
    # libraries and takes the process down without a traceback.
    from .voice import stt

    stt.warm_up()
    tts.warm_up()
    threading.Thread(target=files.start_apps, daemon=True).start()

    log.info("%d tools ready", len(registry))
    log.info("listening on ws://%s:%d%s", CONFIG.host, CONFIG.port, CONFIG.path)

    async def handler(ws: ServerConnection) -> None:
        await connection(ws, model, registry)

    async with serve(handler, CONFIG.host, CONFIG.port):
        await asyncio.Future()  # run until interrupted
