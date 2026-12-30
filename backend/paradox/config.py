"""Configuration. Secrets come from the environment, never from source."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import dotenv_values, find_dotenv, load_dotenv

load_dotenv()
# What backend/.env itself says, as opposed to whatever else is in the environment.
_OWN_SETTINGS = dotenv_values(find_dotenv())



def _complete_path() -> None:
    """Make sure Windows' own programs can be found, for this process only.

    A PC whose PATH has lost the Windows folders still mostly works, but nothing
    that starts PowerShell by name does: the list of installed apps came back
    empty, so no app could be opened, and temperatures were missing.
    """
    windows = Path(os.getenv("SystemRoot") or r"C:\Windows")
    entries = [e for e in os.environ.get("PATH", "").split(os.pathsep) if e]
    known = {e.rstrip("\\/").lower() for e in entries}
    system = windows / "System32"
    for folder in (system, windows, system / "WindowsPowerShell" / "v1.0"):
        if folder.is_dir() and str(folder).lower() not in known:
            entries.append(str(folder))
    os.environ["PATH"] = os.pathsep.join(entries)


if os.name == "nt":
    _complete_path()

# Where the model is allowed to look without being asked. Everything outside
# these roots needs an explicit absolute path from the user.
DEFAULT_ROOTS = [
    Path.home() / "Downloads",
    Path.home() / "Desktop",
    Path.home() / "Documents",
    Path.home() / "Pictures",
    Path.home() / "Videos",
    Path.home() / "Music",
]

# ------------------------------------------------------------------ model --

# The provider is chosen by the model PARADOX_MODEL names, or else by whichever
# key is present. Set PARADOX_PROVIDER to force one.
PROVIDER_KEYS: dict[str, tuple[str, ...]] = {
    "anthropic": ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"),
    "openai": ("OPENAI_API_KEY",),
    "google": ("GEMINI_API_KEY", "GOOGLE_API_KEY"),
}

# How each provider's model names begin.
MODEL_PREFIXES: dict[str, tuple[str, ...]] = {
    "anthropic": ("claude",),
    "openai": ("gpt", "o1", "o3", "o4"),
    "google": ("gemini",),
}

# The default model per provider. Override any of them with PARADOX_MODEL.
DEFAULT_MODEL: dict[str, str] = {
    "anthropic": "claude-opus-5",
    "openai": "gpt-5",
    "google": "gemini-3.6-flash",
}


def _detect_provider() -> str | None:
    forced = os.getenv("PARADOX_PROVIDER")
    if forced:
        return forced.strip().lower()

    # Keys for other programs can be in the environment too: started from a
    # terminal inside the Claude app, Paradox inherited its Anthropic token and
    # sent a Gemini model name to Anthropic, so nothing was ever answered. What
    # was set up for Paradox itself comes first.
    model = (os.getenv("PARADOX_MODEL") or "").strip().lower()
    for provider, prefixes in MODEL_PREFIXES.items():
        if model.startswith(prefixes):
            return provider
    for source in (_OWN_SETTINGS, os.environ):
        for provider, keys in PROVIDER_KEYS.items():
            if any(source.get(k) for k in keys):
                return provider
    return None


@dataclass
class Config:
    host: str = "127.0.0.1"
    port: int = 8765
    path: str = "/ws"

    max_tokens: int = 8000
    effort: str = os.getenv("PARADOX_EFFORT", "high")

    # Hard stop on a single task, so a confused loop cannot run forever.
    max_turns: int = 24
    tool_timeout: float = 45.0

    log_dir: Path = field(default_factory=lambda: Path(__file__).resolve().parents[2] / "logs")
    screenshot_dir: Path = field(
        default_factory=lambda: Path(os.getenv("TEMP", "/tmp")) / "paradox" / "screens"
    )

    @property
    def provider(self) -> str | None:
        """anthropic, openai or google — whichever has a key. None if none do."""
        return _detect_provider()

    @property
    def model(self) -> str:
        explicit = os.getenv("PARADOX_MODEL")
        if explicit:
            return explicit
        return DEFAULT_MODEL.get(self.provider or "anthropic", DEFAULT_MODEL["anthropic"])

    @property
    def api_key(self) -> str | None:
        """The key for the active provider."""
        for name in PROVIDER_KEYS.get(self.provider or "anthropic", ()):
            value = os.getenv(name)
            if value:
                return value
        return None

    # ------------------------------------------------------- whatsapp api --
    # The official Cloud API — a different capability from the UI-automation
    # path in computer/whatsapp.py, not a faster version of it. See
    # computer/whatsapp_api.py and .env.example for what these are and where
    # to get them.

    @property
    def whatsapp_api_token(self) -> str | None:
        return os.getenv("WHATSAPP_API_TOKEN")

    @property
    def whatsapp_phone_number_id(self) -> str | None:
        return os.getenv("WHATSAPP_PHONE_NUMBER_ID")

    @property
    def whatsapp_api_version(self) -> str:
        return os.getenv("WHATSAPP_API_VERSION", "v21.0")

    def ensure_dirs(self) -> None:
        self.log_dir.mkdir(parents=True, exist_ok=True)
        self.screenshot_dir.mkdir(parents=True, exist_ok=True)


CONFIG = Config()
