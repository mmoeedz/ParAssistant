"""The master volume of this computer: reading it, and setting it.

Speaking to muted speakers succeeds as far as Windows is concerned, so without
this a muted PC looks exactly like an assistant that does not answer. And the
volume keys report nothing back, so a volume change could not be confirmed.
"""

from __future__ import annotations

import logging
from ctypes import HRESULT, POINTER, c_float, c_void_p, cast
from ctypes.wintypes import BOOL, DWORD

log = logging.getLogger(__name__)

_RENDER, _CONSOLE = 0, 0


def master(level: float | None = None, muted: bool | None = None) -> tuple[float, bool]:
    """(volume from 0 to 1, muted) of the default output, after applying any change.

    Raises when there is no output device.
    """
    import comtypes
    from comtypes import CLSCTX_ALL, COMMETHOD, GUID, IUnknown

    def skip(count: int) -> list:
        """Methods this does not call, there to keep the ones after them in place."""
        return [COMMETHOD([], HRESULT, f"_unused{i}") for i in range(count)]

    class AudioEndpointVolume(IUnknown):
        _iid_ = GUID("{5CDF2C82-841E-4546-9722-0CF74078229A}")
        _methods_ = [
            *skip(4),
            COMMETHOD([], HRESULT, "SetMasterVolumeLevelScalar", (["in"], c_float, "level"),
                      (["in"], c_void_p, "context")),
            *skip(1),
            COMMETHOD([], HRESULT, "GetMasterVolumeLevelScalar", (["out"], POINTER(c_float), "level")),
            *skip(4),
            COMMETHOD([], HRESULT, "SetMute", (["in"], BOOL, "muted"), (["in"], c_void_p, "context")),
            COMMETHOD([], HRESULT, "GetMute", (["out"], POINTER(BOOL), "muted")),
        ]

    class MMDevice(IUnknown):
        _iid_ = GUID("{D666063F-1587-4E43-81F1-B948E807363F}")
        _methods_ = [
            COMMETHOD([], HRESULT, "Activate", (["in"], POINTER(GUID), "iid"), (["in"], DWORD, "context"),
                      (["in"], c_void_p, "params"), (["out"], POINTER(c_void_p), "interface")),
        ]

    class MMDeviceEnumerator(IUnknown):
        _iid_ = GUID("{A95664D2-9614-4F35-A746-DE8DB63617E6}")
        _methods_ = [
            *skip(1),
            COMMETHOD([], HRESULT, "GetDefaultAudioEndpoint", (["in"], DWORD, "flow"),
                      (["in"], DWORD, "role"), (["out"], POINTER(POINTER(MMDevice)), "device")),
        ]

    comtypes.CoInitialize()
    try:
        devices = comtypes.CoCreateInstance(
            GUID("{BCDE0395-E52F-467C-8E3D-C4579291692E}"), MMDeviceEnumerator, CLSCTX_ALL)
        device = devices.GetDefaultAudioEndpoint(_RENDER, _CONSOLE)
        volume = cast(device.Activate(AudioEndpointVolume._iid_, CLSCTX_ALL, None),
                      POINTER(AudioEndpointVolume))
        if level is not None:
            volume.SetMasterVolumeLevelScalar(min(1.0, max(0.0, level)), None)
        if muted is not None:
            volume.SetMute(muted, None)
        found = float(volume.GetMasterVolumeLevelScalar()), bool(volume.GetMute())
        del volume, device, devices
        return found
    finally:
        comtypes.CoUninitialize()


def silent_reason() -> str | None:
    """Why a spoken reply would not be heard, or None when it would be."""
    try:
        level, muted = master()
    except Exception:  # noqa: BLE001 - not knowing is no reason to say anything
        log.debug("could not read the speaker volume", exc_info=True)
        return None
    if muted:
        return "the sound on this computer is muted"
    if level < 0.01:
        return "the volume on this computer is at zero"
    return None
