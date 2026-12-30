"""Volume, media keys and the clipboard."""

from __future__ import annotations

from ..computer import files as fs
from ..computer import media as player
from ..voice import speakers
from .registry import Tool, ToolResult, integer, schema, string, untrusted


def volume(action: str, percent: int | None = None) -> ToolResult:
    level, muted = speakers.master()
    if action == "set" and percent is None:
        return ToolResult.fail("set needs a percent, 0 to 100")

    if action in ("mute", "unmute"):
        wanted, wanted_mute = level, action == "mute"
    else:
        change = (10 if percent is None else abs(percent)) / 100
        wanted = {"set": (percent or 0) / 100, "up": level + change, "down": level - change}[action]
        wanted = min(1.0, max(0.0, wanted))
        # Asking for a volume means wanting to hear it, as with the volume keys.
        wanted_mute = muted if action == "down" else False
    now, now_muted = speakers.master(None if action in ("mute", "unmute") else wanted, wanted_mute)

    ok = abs(now - wanted) < 0.015 and now_muted == wanted_mute
    state = "muted" if now_muted else f"at {round(now * 100)}%"
    return ToolResult(
        ok=ok,
        summary=f"the volume is now {state}" + ("" if ok else ", which is not what was asked for"),
        evidence=f"volume {state}",
        label=f"Volume {state}" if ok else "The volume did not change",
    )


def media(action: str) -> ToolResult:
    worked, state = player.command(action)
    if state is None and not worked:
        return ToolResult.fail(
            "no music or video player is open, so there is nothing to control. Open one first, "
            "for example Spotify.", label="Nothing is playing")
    status, title, artist = state or ("stopped", "", "")
    track = f"{title} by {artist}" if title and artist else title or "the player"
    return ToolResult(
        ok=worked,
        summary=f"{track!r} is {status}" if worked
                else f"asked the player for {action}, but nothing changed: {track!r} is still {status}",
        evidence=f"{status}: {track}"[:90],
        label={"next": f"Skipped to {track}", "previous": f"Went back to {track}"}.get(
            action, f"{status.capitalize()} {track}") if worked else f"The player ignored {action}",
    )


def clipboard(action: str, text: str | None = None) -> ToolResult:
    if action == "read":
        content = fs.read_clipboard()
        if not content:
            return ToolResult(ok=True, summary="the clipboard is empty",
                              evidence="clipboard empty", label="Read the clipboard")
        preview = content if len(content) <= 1500 else content[:1500] + "…"
        return ToolResult(ok=True, summary=untrusted(preview, "clipboard"),
                          evidence=f"{len(content)} characters on the clipboard",
                          label="Read the clipboard")

    if action == "write":
        if text is None:
            return ToolResult.fail("write needs text")
        fs.write_clipboard(text)
        back = fs.read_clipboard()
        return ToolResult(ok=back == text,
                          summary="clipboard set" if back == text else "clipboard did not take the value",
                          evidence="clipboard now holds the text" if back == text else "write not confirmed",
                          label="Set the clipboard")

    return ToolResult.fail(f"unknown clipboard action: {action}")


TOOLS = [
    Tool(
        name="volume",
        description="Set, raise or lower the system volume, mute or unmute. Reports the level it ended at.",
        schema=schema({
            "action": string("What to do.", ["set", "up", "down", "mute", "unmute"]),
            "percent": integer("The level for set, or how much to change it by for up and down. Default 10."),
        }, ["action"]),
        handler=volume,
        category="media_control",
        label=lambda a: f"Turning volume {a.get('action')}",
    ),
    Tool(
        name="media",
        description="Control what is playing (Spotify, YouTube, VLC): play, pause, next, previous, stop. "
                    "Reports the track and whether it is really playing afterwards.",
        schema=schema({"action": string("What to do.", ["play", "pause", "next", "previous", "stop"])},
                      ["action"]),
        handler=media,
        category="media_control",
        label=lambda a: f"Media {a.get('action')}",
    ),
    Tool(
        name="clipboard",
        description="Read or write the Windows clipboard. Reading is how you pick up copied text or files.",
        schema=schema({
            "action": string("read or write.", ["read", "write"]),
            "text": string("Text to put on the clipboard, when writing."),
        }, ["action"]),
        handler=clipboard,
        category=lambda a: "read_screen" if a.get("action") == "read" else "input_control",
        label=lambda a: "Reading the clipboard" if a.get("action") == "read" else "Setting the clipboard",
    ),
]
