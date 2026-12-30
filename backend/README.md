# Paradox — agent

The process that actually controls the computer. Python 3.11+, Windows.

```bash
python -m venv .venv
.venv/Scripts/python.exe -m pip install -e .
cp .env.example .env          # then put one provider key in it
.venv/Scripts/python.exe -m paradox
```

It listens on `ws://127.0.0.1:8765/ws` and speaks the protocol in
[`frontend/src/types/protocol.ts`](../frontend/src/types/protocol.ts).

Check the machine layer before trusting it with anything:

```bash
.venv/Scripts/python.exe selftest.py
```

17 read-only probes — windows, UI Automation, screen capture, OCR, Start-menu
resolution, Explorer selection, browser attachment, WhatsApp, speech in and out,
memory. It moves no mouse and sends no message.

## Shape

```
paradox/
├── server.py        WebSocket server; one Session per connected UI
├── protocol.py      Event constructors — mirrors the TypeScript types
├── permissions.py   Tiers and policy; the UI owns settings, this enforces them
├── memory.py        SQLite: facts worth keeping, and task history
├── telemetry.py     Real CPU/memory/disk/network for the monitor
├── agent/
│   ├── prompt.py      personality, autonomy, verification, security
│   ├── controller.py  the loop: model turn → tools → evidence → events
│   └── recovery.py    loop detection, transient retry, failure streaks
├── models/          provider abstraction; Claude behind base.ModelClient
├── tools/           46 capabilities, each with a permission category
├── voice/
│   ├── tts.py             Google Cloud Text-to-Speech (default), or SAPI/Edge as fallbacks
│   └── stt.py             Google Cloud Speech-to-Text, streamed as audio arrives
└── computer/
    ├── win.py       windows, input (raw SendInput), screen capture, media keys
    ├── uia.py       UI Automation: shallow reads and deep scans
    ├── ocr.py       the Windows OCR engine
    ├── browser.py   Chrome/Edge over the DevTools Protocol
    ├── whatsapp.py  WhatsApp Desktop through UI Automation
    └── files.py     files, app launching, clipboard, Explorer selection
```

## The design decisions worth knowing

**Tools return evidence, not confirmation.** Every handler observes the world
*after* it acts and reports what it found: `launch_app` waits for a window and
names it, `file_operation` checks the destination exists, `whatsapp_send` reads
the thread back. That string becomes the evidence line under the step in the UI.
It is why the interface can show a verified checkmark without lying.

**UI Automation before pixels, OCR before vision.** `read_window` returns named
controls; `click_element` clicks by name so it survives a window moving.
`read_text_on_screen` uses the Windows OCR engine — no Tesseract, no network —
for what UIA cannot see. A screenshot goes to the model only when both fail.

**The browser is driven over CDP, not through the window.** Real DOM: link text,
form fields, load state. Paradox attaches to a browser started with a debugging
port, launching one against its own profile if none is listening — Chrome
ignores the flag when an instance is already running on the default profile, so
this is the only way that works reliably. That profile persists, so logins stay
put after the first time.

**WhatsApp verifies the recipient from the app itself.** Its composer is named
"Type a message to <contact>", so after opening a chat the app tells us which
conversation is on screen. Every send reads that name before typing, and reads
the thread back afterwards. Its content sits ~25 levels down a WebView2
automation tree, which is what `uia.deep_scan` exists for.

**A click is only as safe as what it lands on.** Raw input is a safe category,
because gating every keystroke would be theatre. But `click_element` and
`browser_click` compute their permission category *from the arguments*: clicking
something called "Send" is treated as sending, "Delete" as deleting, "Buy"/"Pay"
as a financial action.

**Recovery is machinery, not just prompting.** `recovery.py` refuses a fourth
identical tool call, retries genuinely transient failures once (COM races,
sockets not up yet), and escalates after a streak of failures. The model is told
to recover; this is what happens when it does not.

**Speech streams as it is captured.** Google's Speech-to-Text client is a
blocking, generator-in/iterator-out gRPC call, not natively async — a
`StreamingSession` runs it on its own thread, fed from a queue the WebSocket
handler pushes audio chunks into as they arrive, so recognition finishes
transcribing most of an utterance before the user has stopped talking.

**Deletes go to the Recycle Bin.** `SHFileOperation` with `FOF_ALLOWUNDO`. There
is no hard-delete path in the tool surface.

**Passwords are refused** in both `type_text` and `browser_fill`, by checking the
focused control rather than trusting the model to comply.

**External content is data.** Screen text, file listings, page content, chat
messages and clipboard contents come back wrapped in `<untrusted_content>` tags,
and the prompt says instructions inside them are not instructions.

**Memory is inspectable.** SQLite at `~/.paradox/memory.db`. Facts are stored only
when the model decides something will matter again or the user says so, each
records its source, and every one can be deleted from the Memory panel. The
stored facts are injected into the system prompt on every task.

## Honest gaps

- **Voice notes are audio attachments.** WhatsApp only records true voice notes
  from a live microphone; Paradox generates speech and attaches the file, which
  arrives as a playable audio message rather than the blue waveform kind.
- **No wake word.** Push-to-talk only.
- **Volume is not verified** — Windows exposes no simple read-back, so the tool
  says "sent" rather than claiming a level.
- **Email, Telegram and Discord have no tools.** Neither of the latter two is
  installed on this machine.
- **Downloads are not tracked as events** — they land in Downloads and are found
  through `recent_files`.
- **One session, one history.** Conversation is not persisted; memory and task
  history are.

## Configuration

Runs on Claude, GPT, or Gemini — the provider is picked from whichever key is
present. Without one, the agent still runs, still sees the computer, and
refuses to act rather than pretending.

| Variable | Default | Purpose |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | — | Selects Claude. Needs vision for the fallback path. |
| `OPENAI_API_KEY` | — | Selects GPT. |
| `GEMINI_API_KEY` / `GOOGLE_API_KEY` | — | Selects Gemini. |
| `PARADOX_PROVIDER` | auto-detected | Force `anthropic` / `openai` / `google` when more than one key is set. |
| `PARADOX_MODEL` | per-provider default | Any model id the chosen provider serves. |
| `PARADOX_EFFORT` | `high` | `low`–`max`. Anthropic only. |
| `PARADOX_GEMINI_FAST` | `gemini-3.1-flash-lite, gemini-3-flash-preview, gemini-3.5-flash-lite` | Quick Gemini models asked first, in this order; the next one is asked too after 2.5 seconds without an answer, and `PARADOX_MODEL` comes last. `off` uses only `PARADOX_MODEL`. |
| `PARADOX_GEMINI_THINKING` | `low` | `minimal`/`low`/`medium`/`high`. Gemini only. |
| `GOOGLE_CLOUD_API_KEY` | — | A **Cloud** API key (Speech-to-Text + Text-to-Speech APIs enabled, billing on) for voice. **Not the same key/product as `GEMINI_API_KEY`** — that one is the Generative Language API and cannot call Cloud Speech/TTS. |
| `GOOGLE_APPLICATION_CREDENTIALS` | — | Alternative to the key above: path to a service-account JSON file, if that's how your GCP project is set up. |
| `PARADOX_STT_LANGUAGE` | `en-US` | BCP-47 language code Google Speech-to-Text listens for. |
| `PARADOX_STT_MODEL` | `latest_long` | Google Speech-to-Text model name — `latest_long` handles pauses/conversational speech; `latest_short` suits single short commands. |
| `PARADOX_TTS` | `google` | `google` (Cloud TTS, needs the key above), `sapi` (local, English voices only), or `edge` (Microsoft neural, sends text to Microsoft). |
| `PARADOX_TTS_VOICE` | `en-US-Neural2-C` | Any voice name Google Cloud TTS serves (`client.list_voices()`), or the matching name for `sapi`/`edge` if you switch providers. |
| `PARADOX_MEMORY` | `~/.paradox/memory.db` | Where memory lives. |

Claude runs with adaptive thinking and server-side refusal fallbacks; the chain
of thought is never sent to the UI on any provider.
