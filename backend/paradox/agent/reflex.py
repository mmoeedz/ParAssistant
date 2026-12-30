"""Simple commands, done at once without asking the model.

"Pause the music" needs no thinking, yet going through the model costs one
request to pick the tool and a second to say "Done." — a couple of seconds at
best, and two of the few requests a minute the free tier allows.

This recognises a command only when the WHOLE sentence is one of a few plain
forms and what it names exists on this PC. Anything else ("open Notepad and
write a list", an app it is not sure about) returns None and goes to the model
as before: being slower is fine, doing the wrong thing is not. The tools, the
permission checks and the evidence are the same ones the model uses.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from ..computer import files, win


@dataclass
class Reflex:
    """Either a tool to run, or something that can simply be answered."""

    tool: str | None = None
    arguments: dict[str, Any] | None = None
    reply: str | None = None


_POLITE = re.compile(
    r"^(?:(?:hey|ok|okay|please|now|just|paradox|can you|could you|would you|will you|"
    r"i want you to|i'd like you to)[ ,]+)+|(?:[ ,]+(?:please|now|for me|right now|thanks|thank you))+$")
_NUMBERS = {w: n for n, w in enumerate(
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen "
    "sixteen seventeen eighteen nineteen".split())}
_NUMBERS |= {w: 10 * n for n, w in enumerate(
    "twenty thirty forty fifty sixty seventy eighty ninety".split(), start=2)}
_NUMBERS |= {"hundred": 100, "a hundred": 100, "one hundred": 100, "half": 50, "full": 100,
             "max": 100, "maximum": 100}

_SOUND = r"(?:the |my )?(?:volume|sound|audio)"
_MUSIC = r"(?:the |this |that |my )?(?:music|song|track|video|playback|spotify|audio)"
_AMOUNT = r"(?P<n>[a-z0-9 -]+?)(?: ?%| percent)?"

_FIXED: list[tuple[str, str, dict[str, Any]]] = [
    (rf"mute(?: {_SOUND}| it| everything)?", "volume", {"action": "mute"}),
    (rf"unmute(?: {_SOUND}| it| everything)?", "volume", {"action": "unmute"}),
    (rf"(?:turn |put )?{_SOUND} up|(?:turn |put )up {_SOUND}|(?:turn|put) it up|louder|make it louder|"
     rf"(?:increase|raise) {_SOUND}", "volume", {"action": "up"}),
    (rf"(?:turn |put )?{_SOUND} down|(?:turn |put )down {_SOUND}|(?:turn|put) it down|quieter|make it quieter|"
     rf"(?:decrease|lower|reduce) {_SOUND}", "volume", {"action": "down"}),
    (rf"pause(?: {_MUSIC}| it)?|(?:stop|hold) {_MUSIC}", "media", {"action": "pause"}),
    (rf"(?:resume|unpause|continue)(?: {_MUSIC}| it| playing)?|play(?: {_MUSIC})?", "media", {"action": "play"}),
    (rf"(?:play |go to )?(?:the )?next(?: song| track| one)?|skip(?: {_MUSIC}| it| this)?", "media",
     {"action": "next"}),
    (r"(?:play |go to |go back to )?(?:the )?(?:previous|last)(?: song| track| one)|previous", "media",
     {"action": "previous"}),
]


def _number(text: str) -> int | None:
    text = text.strip().replace("-", " ")
    if text.isdigit():
        return int(text)
    if text in _NUMBERS:
        return _NUMBERS[text]
    tens, _, ones = text.partition(" ")
    if _NUMBERS.get(tens, 0) in range(20, 100, 10) and 0 < _NUMBERS.get(ones, 0) < 10:
        return _NUMBERS[tens] + _NUMBERS[ones]
    return None


def _app(name: str) -> str | None:
    """The one installed app this can only mean, or None."""
    wanted = win.words(name)
    if len(wanted) < 2:
        return None
    apps = {app_id: app for app, app_id in files.start_apps()}
    exact = ({app for app in apps.values() if app.lower() == name.strip()}  # Notepad, not Notepad++
             or {app for app in apps.values() if win.words(app) == wanted})
    if exact:
        return exact.pop() if len(exact) == 1 else None
    # "chrome" for Google Chrome — but only when nothing else has that word.
    having = {app for app in apps.values() if f" {wanted} " in f" {win.words(app)} "}
    return having.pop() if len(having) == 1 else None


def _window(name: str) -> str | None:
    """The title of the one open window this can only mean, or None."""
    found = win.app_windows(name) if len(win.words(name)) >= 2 else []
    if len(found) != 1:
        return None
    title = found[0].title
    # The tool looks windows up by title, so the title has to be unambiguous too.
    return title if len(win.find_windows(title)) == 1 else None


def match(text: str) -> Reflex | None:
    """What to do straight away, or None to leave it to the model."""
    said = re.sub(r"[.!?]+$", "", text.strip().lower().replace("’", "'")).strip()
    said = _POLITE.sub("", said).strip(" ,")
    if not said or len(said) > 60:
        return None

    for pattern, tool, arguments in _FIXED:
        if re.fullmatch(pattern, said):
            return Reflex(tool, dict(arguments))

    level = re.fullmatch(rf"(?:(?:set|turn|put|change|make) )?{_SOUND}(?: up| down)?(?: to| at)? {_AMOUNT}", said)
    if level and (n := _number(level["n"])) is not None and 0 <= n <= 100:
        return Reflex("volume", {"action": "set", "percent": n})
    change = re.fullmatch(rf"(?:turn |put )?{_SOUND} (?P<way>up|down) by {_AMOUNT}", said)
    if change and (n := _number(change["n"])) is not None and 0 < n <= 100:
        return Reflex("volume", {"action": change["way"], "percent": n})

    if re.fullmatch(r"(?:what(?:'s| is) the time|what time is it|tell me the time)", said):
        return Reflex(reply=f"It is {datetime.now():%I:%M %p}.".replace(" 0", " "))
    if re.fullmatch(r"(?:what(?:'s| is) (?:the |today's )date(?: today)?|what day is (?:it|today)(?: today)?|"
                    r"what(?:'s| is) today)", said):
        now = datetime.now()
        return Reflex(reply=f"It is {now:%A}, {now.day} {now:%B %Y}.")

    verb, _, name = said.partition(" ")
    if verb == "switch" and name.startswith("to "):
        verb, name = "focus", name[3:]
    name = re.sub(r"^(?:up )?(?:the |my )?|(?: app| application| program| window)$", "", name).strip()
    if verb in ("open", "launch", "start", "run") and (app := _app(name)):
        return Reflex("launch_app", {"name": app})
    if verb == "focus" and (title := _window(name)):
        return Reflex("focus_window", {"window": title})
    if verb in ("close", "minimize", "minimise", "maximize", "maximise", "quit", "exit") and (
            title := _window(name)):
        action = {"quit": "close", "exit": "close"}.get(verb, verb.replace("ise", "ize"))
        return Reflex("window_action", {"window": title, "action": action})
    return None
