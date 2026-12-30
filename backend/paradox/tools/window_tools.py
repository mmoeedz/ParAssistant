"""Launching applications and moving windows around."""

from __future__ import annotations

import time
from typing import Callable

from ..computer import files, win
from .registry import Tool, ToolResult, schema, string


def launch_app(name: str) -> ToolResult:
    # "Open it" when it is open already means bring it back, not a second copy.
    for window in win.app_windows(name):
        if win.focus_window(window.hwnd):
            return ToolResult(
                ok=True,
                summary=f"{window.title!r} was already open and is now in front.",
                evidence=f"already open, now in front: {window.title}",
                label=f"Switched to {window.title}",
                observation={"activeWindow": window.title, "method": "uia"},
            )

    before = {w.hwnd for w in win.list_windows()}
    was_in_front = win.active_window()
    try:
        what = files.launch(name)
    except FileNotFoundError as exc:
        return ToolResult.fail(str(exc), label=f"Could not find {name}")

    # Verify: a new window, or the app's own window coming forward. Most apps
    # take well under a second, so look often. A new window that does not look
    # like the app (a notification, say) only counts once the app had its chance.
    wanted = name.lower().strip()
    appeared = came_forward = None
    started = time.monotonic()
    while appeared is None and came_forward is None and (waited := time.monotonic() - started) < 6:
        time.sleep(0.1)
        fresh = [w for w in win.list_windows() if w.hwnd not in before and w.title]
        named = [w for w in fresh if _is_app(w, wanted)]
        appeared = (named or (fresh if waited > 1.5 else []) or [None])[0]
        active = win.active_window()
        if active and active.hwnd in before and _is_app(active, wanted) and (
                was_in_front is None or active.hwnd != was_in_front.hwnd):
            came_forward = active
        elif waited > 2 and any(_is_app(w, wanted) for w in win.list_windows()):
            break  # it was open already and is not going to open a second window

    if appeared:
        return ToolResult(
            ok=True,
            summary=f"{what}. New window: {appeared.title!r} ({appeared.process}).",
            evidence=f"window opened: {appeared.title or appeared.process}",
            label=f"Opened {appeared.title or name}",
            observation={"activeWindow": appeared.title or appeared.process, "method": "uia"},
        )

    # Already running: "open it" still means the user wants to see it.
    existing = came_forward or next((w for w in win.list_windows() if _is_app(w, wanted)), None)
    if existing:
        shown = came_forward is not None or win.focus_window(existing.hwnd)
        return ToolResult(
            ok=shown,
            summary=f"{what}. It was already running: {existing.title!r}, "
                    + ("now in front." if shown else "but Windows would not bring it to the front."),
            evidence=f"already open: {existing.title}",
            label=f"Switched to {existing.title}" if shown else f"{name} is open behind other windows",
        )

    return ToolResult(
        ok=False,
        summary=f"{what}, but no window appeared within 6 seconds. "
                "It may still be starting, or it may have failed. Observe the screen to check.",
        evidence="no window appeared within 6s",
        label=f"Launched {name} — no window yet",
    )


def _is_app(window: win.WindowInfo, name: str) -> bool:
    return name in window.title.lower() or name in window.process.lower().removesuffix(".exe")


def list_windows() -> ToolResult:
    windows = win.list_windows()
    if not windows:
        return ToolResult(ok=True, summary="no visible windows", evidence="0 windows open")
    listing = "\n".join(f"- {w.describe()}" for w in windows[:40])
    active = win.active_window()
    return ToolResult(
        ok=True,
        summary=f"{len(windows)} open windows:\n{listing}\n\n"
                f"Foreground: {active.title if active else 'unknown'!r}",
        evidence=f"{len(windows)} windows open",
        label="Listed open windows",
    )


def focus_window(window: str) -> ToolResult:
    matches = win.find_windows(window)
    if not matches:
        return ToolResult.fail(
            f"no open window matches {window!r}. Use list_windows to see what is open, "
            "or launch_app if it is not running.",
            label=f"No window matching {window!r}",
        )

    target = matches[0]
    ok = win.focus_window(target.hwnd)
    active = win.active_window()
    if ok or (active and active.hwnd == target.hwnd):
        return ToolResult(
            ok=True,
            summary=f"{target.title!r} is now in the foreground.",
            evidence=f"foreground: {target.title or target.process}",
            label=f"Switched to {target.title or target.process}",
            observation={"activeWindow": target.title or target.process, "method": "uia"},
        )

    return ToolResult(
        ok=False,
        summary=f"could not bring {target.title!r} forward; the foreground is still "
                f"{active.title if active else 'unknown'!r}. Windows blocks focus stealing "
                "in some states — try again, or ask the user to click the window.",
        evidence=f"focus refused; still on {active.title if active else 'unknown'}",
        label=f"Could not focus {target.title or window}",
    )


def window_action(window: str, action: str) -> ToolResult:
    matches = win.find_windows(window)
    if not matches:
        return ToolResult.fail(f"no open window matches {window!r}", label=f"No window matching {window!r}")

    target = matches[0]
    title = target.title or target.process
    win.window_action(target.hwnd, action)

    if action == "close":
        gone = _within(2.5, lambda: not win.window_exists(target.hwnd))
        others = win.app_windows(window) if gone else []
        return ToolResult(
            ok=gone,
            summary=f"{title!r} " + ("is closed."
                                     + (f" Still open: {', '.join(repr(w.title) for w in others[:5])}."
                                        if others else "") if gone else
                                     "did not close — it may be asking to save something. "
                                     "Observe the screen."),
            evidence="window closed" if gone else "still open after close",
            label=f"Closed {title}" if gone else f"{title} did not close",
        )

    wanted = {"minimize": ("minimized",), "maximize": ("maximized",)}.get(action, ("normal", "maximized"))
    ok = _within(1.0, lambda: win._state(target.hwnd) in wanted)
    state = win._state(target.hwnd) if win.window_exists(target.hwnd) else "gone"
    return ToolResult(
        ok=ok,
        summary=f"{title!r} is now {state}.",
        evidence=f"{title}: {state}",
        label=f"{action.capitalize()}d {title}" if ok else f"{title} did not {action}",
    )


def _within(seconds: float, check: Callable[[], bool]) -> bool:
    """Whether `check` comes true in time, returning the moment it does."""
    deadline = time.monotonic() + seconds
    while not check():
        if time.monotonic() > deadline:
            return False
        time.sleep(0.05)
    return True


TOOLS = [
    Tool(
        name="launch_app",
        description=(
            "Open an application, file, folder or URL. Accepts a Start-menu name "
            "('WhatsApp', 'Spotify', 'Notepad'), an executable, a full path, or an http(s) URL. "
            "An app that is open already is brought to the front instead of started twice. "
            "Waits for the window and reports what actually appeared."
        ),
        schema=schema({"name": string("App name, path, or URL to open.")}, ["name"]),
        handler=launch_app,
        category="open_apps",
        label=lambda a: f"Opening {a.get('name')}",
    ),
    Tool(
        name="list_windows",
        description="List open windows with their titles, processes and state. Cheap; use it to orient.",
        schema=schema({}),
        handler=list_windows,
        category="read_screen",
        label=lambda a: "Checking what is open",
    ),
    Tool(
        name="focus_window",
        description=(
            "Bring a window to the foreground by title or process name. Always focus a window "
            "before typing into it — keystrokes go to whatever has focus."
        ),
        schema=schema({"window": string("Part of the window title or the process name.")}, ["window"]),
        handler=focus_window,
        category="open_apps",
        label=lambda a: f"Switching to {a.get('window')}",
    ),
    Tool(
        name="window_action",
        description="Minimize, maximize, restore or close a window.",
        schema=schema({
            "window": string("Part of the window title or the process name."),
            "action": string("What to do.", ["minimize", "maximize", "restore", "close"]),
        }, ["window", "action"]),
        handler=window_action,
        category=lambda a: "open_apps" if a.get("action") != "close" else "open_apps",
        label=lambda a: f"{a.get('action', 'changing').capitalize()} {a.get('window')}",
    ),
]
