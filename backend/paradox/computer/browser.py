"""Chrome and Edge, through the DevTools Protocol.

Driving the browser over CDP rather than through the window gives real DOM
access: element text, links, form fields, load state. That is the difference
between "click at 640,318 and hope" and "click the link whose text is X".

Attachment model: Paradox talks to a browser started with a remote debugging
port. If one is already listening it attaches to that; otherwise it launches
one against a dedicated Paradox profile, because Chrome ignores the debugging
flag when an instance is already running on the default profile. That profile
persists between runs, so logins stay put after the first time.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

from websockets.sync.client import connect

DEBUG_PORT = 9222
PROFILE_DIR = Path(os.getenv("LOCALAPPDATA", str(Path.home()))) / "Paradox" / "browser-profile"

CHROME_PATHS = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
]
EDGE_PATHS = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
]


class BrowserError(RuntimeError):
    pass


@dataclass
class Tab:
    id: str
    title: str
    url: str
    ws_url: str

    def describe(self) -> str:
        return f"{self.title or '(untitled)'} — {self.url[:90]}"


# ------------------------------------------------------------- lifecycle --


def _http(path: str, port: int = DEBUG_PORT, timeout: float = 2.0) -> Any:
    url = f"http://127.0.0.1:{port}{path}"
    with urllib.request.urlopen(url, timeout=timeout) as response:  # noqa: S310 - localhost only
        return json.loads(response.read().decode("utf-8"))


def is_attached(port: int = DEBUG_PORT) -> bool:
    try:
        _http("/json/version", port)
        return True
    except Exception:
        return False


def _exe(browser: str) -> str:
    paths = EDGE_PATHS if browser.lower().startswith("edge") else CHROME_PATHS
    for path in paths:
        if Path(path).exists():
            return path
    found = shutil.which("chrome") or shutil.which("msedge")
    if found:
        return found
    raise BrowserError(f"could not find {browser} on this machine")


def launch(browser: str = "chrome", port: int = DEBUG_PORT, timeout: float = 20.0) -> str:
    """Attach to a debuggable browser, starting one if needed."""
    if is_attached(port):
        return "attached to the browser already listening for automation"

    exe = _exe(browser)
    PROFILE_DIR.mkdir(parents=True, exist_ok=True)
    subprocess.Popen(
        [
            exe,
            f"--remote-debugging-port={port}",
            f"--user-data-dir={PROFILE_DIR}",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-session-crashed-bubble",
            "about:blank",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    deadline = time.time() + timeout
    while time.time() < deadline:
        if is_attached(port):
            return f"launched {Path(exe).stem} with automation enabled"
        time.sleep(0.4)

    raise BrowserError(
        f"{Path(exe).stem} did not open a debugging port within {timeout:g}s. "
        "If a normal browser window is already running, Windows may have reused it."
    )


def browser_ws(port: int = DEBUG_PORT) -> str:
    return _http("/json/version", port)["webSocketDebuggerUrl"]


# ------------------------------------------------------------------ CDP --


def call(ws_url: str, method: str, params: dict[str, Any] | None = None,
         timeout: float = 25.0) -> dict[str, Any]:
    """One CDP command. Opens a connection, sends, waits for that id."""
    try:
        with connect(ws_url, open_timeout=8, max_size=None) as ws:
            ws.send(json.dumps({"id": 1, "method": method, "params": params or {}}))
            deadline = time.time() + timeout
            while time.time() < deadline:
                raw = ws.recv(timeout=max(0.1, deadline - time.time()))
                message = json.loads(raw)
                if message.get("id") != 1:
                    continue  # an event; not our answer
                if "error" in message:
                    raise BrowserError(message["error"].get("message", "CDP error"))
                return message.get("result", {})
    except BrowserError:
        raise
    except Exception as exc:
        raise BrowserError(f"browser connection failed: {exc}") from exc
    raise BrowserError(f"{method} timed out after {timeout:g}s")


class Page:
    """One connection to a tab, kept for steps that belong together.

    `call` opens a new connection each time, but some things only last as long
    as the connection that saw them: the ids of the page's elements, and a
    message box the page has put up.
    """

    def __init__(self, tab: Tab) -> None:
        try:
            self.ws = connect(tab.ws_url, open_timeout=8, max_size=None)
        except Exception as exc:
            raise BrowserError(f"browser connection failed: {exc}") from exc
        self._id = 0
        self.dialog: dict[str, Any] | None = None
        self.loading = False

    def post(self, method: str, params: dict[str, Any] | None = None) -> int:
        """Send without waiting for the answer."""
        self._id += 1
        self.ws.send(json.dumps({"id": self._id, "method": method, "params": params or {}}))
        return self._id

    def send(self, method: str, params: dict[str, Any] | None = None, timeout: float = 25.0) -> dict[str, Any]:
        wanted = self.post(method, params)
        deadline = time.time() + timeout
        while time.time() < deadline:
            message = self._next(deadline - time.time())
            if message and message.get("id") == wanted:
                if "error" in message:
                    raise BrowserError(message["error"].get("message", "CDP error"))
                return message.get("result", {})
        raise BrowserError(f"{method} timed out after {timeout:g}s")

    def listen(self, seconds: float) -> None:
        """Take in what the page does next, up to its first message box."""
        deadline = time.time() + seconds
        while time.time() < deadline and self.dialog is None:
            self._next(deadline - time.time())

    def _next(self, timeout: float) -> dict[str, Any] | None:
        try:
            message = json.loads(self.ws.recv(timeout=max(0.01, timeout)))
        except TimeoutError:
            return None
        except Exception as exc:
            raise BrowserError(f"browser connection failed: {exc}") from exc
        event = message.get("method")
        if event == "Page.javascriptDialogOpening":
            self.dialog = message.get("params", {})
        elif event in ("Page.frameStartedLoading", "Page.frameNavigated"):
            self.loading = True
        return message

    def close(self) -> None:
        try:
            self.ws.close()
        except Exception:  # noqa: BLE001 - it is going away either way
            pass


# Tabs with a question ("Leave this page?") waiting for an answer. A page stands
# still until it gets one, so everything else asked of it would just time out.
_asking: dict[str, Page] = {}


def _act(tab: Tab, action: Callable[[Page], Any], watch: float = 0.4) -> tuple[Any, bool, str]:
    """Do something to a page and see what comes of it.

    Returns (what the action returned, whether the page is loading something
    new, a note about any message box). A plain message only has an OK button,
    so it is pressed; a question is left for `handle_dialog`.
    """
    page = Page(tab)
    try:
        page.send("Page.enable")
        result = action(page)
        page.listen(watch)
        notes = []
        while page.dialog and page.dialog.get("type") == "alert" and len(notes) < 5:
            notes.append(f"The page showed a message: {page.dialog.get('message')!r} (now closed).")
            page.dialog = None
            page.send("Page.handleJavaScriptDialog", {"accept": True}, timeout=8)
            page.listen(0.2)
        if page.dialog:
            notes.append(f"The page is asking {page.dialog.get('message')!r} and waits for an answer: "
                         "use browser_dialog.")
            _asking[tab.id], page = page, None
        return result, bool(page and page.loading), " ".join(notes)
    finally:
        if page:
            page.close()


def tabs(port: int = DEBUG_PORT) -> list[Tab]:
    pages = [
        t for t in _http("/json/list", port)
        if t.get("type") == "page" and not str(t.get("url", "")).startswith("devtools://")
    ]
    return [
        Tab(id=t["id"], title=t.get("title", ""), url=t.get("url", ""),
            ws_url=t.get("webSocketDebuggerUrl", ""))
        for t in pages
        if t.get("webSocketDebuggerUrl")
    ]


def active_tab(port: int = DEBUG_PORT) -> Tab:
    found = tabs(port)
    if not found:
        raise BrowserError("the browser has no open pages")
    # /json/list is most-recently-focused first.
    return found[0]


def open_tab(url: str, port: int = DEBUG_PORT) -> Tab:
    call(browser_ws(port), "Target.createTarget", {"url": url})
    time.sleep(0.6)
    for tab in tabs(port):
        if tab.url.startswith(url[:40]) or url in tab.url:
            return tab
    return active_tab(port)


def close_tab(target_id: str, port: int = DEBUG_PORT) -> None:
    call(browser_ws(port), "Target.closeTarget", {"targetId": target_id})


def activate_tab(target_id: str, port: int = DEBUG_PORT) -> None:
    call(browser_ws(port), "Target.activateTarget", {"targetId": target_id})


# ------------------------------------------------------------ page verbs --


def evaluate(tab: Tab, expression: str, timeout: float = 25.0) -> Any:
    """Run JS in the page and return a JSON-serialisable result."""
    if tab.id in _asking:
        question = (_asking[tab.id].dialog or {}).get("message")
        raise BrowserError(f"the page is waiting for an answer to {question!r}; use browser_dialog first")
    result = call(
        tab.ws_url,
        "Runtime.evaluate",
        {
            "expression": expression,
            "returnByValue": True,
            "awaitPromise": True,
            "userGesture": True,
        },
        timeout=timeout,
    )
    if result.get("exceptionDetails"):
        detail = result["exceptionDetails"]
        message = detail.get("exception", {}).get("description") or detail.get("text")
        raise BrowserError(f"page script failed: {str(message)[:300]}")
    return result.get("result", {}).get("value")


def wait_for_load(tab: Tab, timeout: float = 20.0) -> bool:
    """Wait until the page can be used, which is before its last advert is in."""
    started = time.time()
    readable_since = None
    while (now := time.time()) - started < timeout:
        try:
            state = evaluate(tab, "document.readyState", timeout=5)
        except BrowserError:
            state = None
        if state == "complete":
            time.sleep(0.15)  # let late scripts settle a moment
            return True
        if state == "interactive":
            readable_since = readable_since or now
            if now - readable_since > 1.5:
                return True
        time.sleep(0.1)
    return False


def navigate(tab: Tab, url: str, timeout: float = 25.0) -> Tab:
    if not url.startswith(("http://", "https://", "file://", "about:")):
        url = "https://" + url
    result, _, _ = _act(tab, lambda page: page.send("Page.navigate", {"url": url}, timeout=timeout), watch=0.1)
    if result.get("errorText"):
        raise BrowserError(f"{url} did not open: {result['errorText']}")
    wait_for_load(tab, timeout)
    for refreshed in tabs():
        if refreshed.id == tab.id:
            return refreshed
    return tab


# JS helpers injected into the page. Kept in one place so the shapes returned
# to the model stay consistent.
JS_READ = """
(() => {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  };
  const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const main = document.querySelector('main, article, [role=main]') || document.body;
  const links = [...document.querySelectorAll('a[href]')]
    .filter(visible).slice(0, 60)
    .map((a) => ({ text: clean(a.innerText).slice(0, 120), href: a.href }))
    .filter((l) => l.text);
  const wordsOf = (l) => {
    const copy = l.cloneNode(true);
    copy.querySelectorAll('select, textarea, button').forEach((inside) => inside.remove());
    return copy.textContent;
  };
  const namesOf = (c) => [
    [...(c.labels || [])].map(wordsOf).join(' '), c.getAttribute('aria-label'),
    (c.getAttribute('aria-labelledby') || '').split(' ').map((i) => document.getElementById(i)?.innerText || '').join(' '),
    c.placeholder, c.name, c.id, c.title].map(clean).filter(Boolean);
  const fields = [...document.querySelectorAll('input, textarea, select')]
    .filter(visible).slice(0, 30)
    .map((el) => ({
      label: namesOf(el)[0] || '',
      type: el.type || el.tagName.toLowerCase(),
      value: (el.type === 'password') ? '(hidden)' : clean(el.value).slice(0, 80),
    }));
  const buttons = [...document.querySelectorAll('button, [role=button], input[type=submit]')]
    .filter(visible).slice(0, 40)
    .map((b) => clean(b.innerText || b.value || b.getAttribute('aria-label'))).filter(Boolean);
  return {
    title: document.title,
    url: location.href,
    text: clean(main.innerText).slice(0, %TEXT_LIMIT%),
    links, fields, buttons,
  };
})()
"""

JS_CLICK = """
(() => {
  const target = %TARGET%;
  const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none';
  };
  let el = null;
  if (target.selector) {
    el = document.querySelector(target.selector);
  } else {
    const needle = target.text.toLowerCase();
    const candidates = [...document.querySelectorAll(
      'a, button, [role=button], input[type=submit], input[type=button], [role=link], [role=tab], '
      + '[role=menuitem], [role=option], [role=checkbox], summary, label, [onclick]')]
      .filter(visible);
    el = candidates.find((c) => clean(c.innerText || c.value || c.getAttribute('aria-label') || '')
          .toLowerCase() === needle)
      || candidates.find((c) => clean(c.innerText || c.value || c.getAttribute('aria-label') || '')
          .toLowerCase().includes(needle));
  }
  if (!el) return { ok: false, reason: 'no matching element' };
  el.scrollIntoView({ block: 'center' });
  const label = clean(el.innerText || el.value || el.getAttribute('aria-label') || el.tagName);
  const href = el.href || null;
  // Not right here: a message box opened by the click would hold up this answer.
  setTimeout(() => el.click(), 0);
  return { ok: true, label: label.slice(0, 120), href };
})()
"""

JS_FILL = """
(() => {
  const target = %TARGET%;
  const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const wordsOf = (l) => {
    const copy = l.cloneNode(true);
    copy.querySelectorAll('select, textarea, button').forEach((inside) => inside.remove());
    return copy.textContent;
  };
  const namesOf = (c) => [
    [...(c.labels || [])].map(wordsOf).join(' '), c.getAttribute('aria-label'),
    (c.getAttribute('aria-labelledby') || '').split(' ').map((i) => document.getElementById(i)?.innerText || '').join(' '),
    c.placeholder, c.name, c.id, c.title].map(clean).filter(Boolean);
  const visible = (c) => c.getBoundingClientRect().width > 0;
  const all = [...document.querySelectorAll('input, textarea, select, [contenteditable=true]')]
    .filter((c) => !['hidden', 'submit', 'button', 'file', 'checkbox', 'radio', 'image'].includes(c.type) && visible(c));
  const wanted = clean(target.text).toLowerCase();
  let el = null;
  if (target.selector) el = document.querySelector(target.selector);
  else if (wanted) {
    el = all.find((c) => namesOf(c).some((n) => n.toLowerCase() === wanted))
      || all.find((c) => namesOf(c).some((n) => n.toLowerCase().includes(wanted)));
    // A search box is often just an icon with no name at all.
    if (!el && /search/.test(wanted)) el = all.find((c) => c.type === 'search') || (all.length === 1 ? all[0] : null);
    if (!el) return { ok: false, reason: 'the fields here are: ' + (all.map((c) => namesOf(c)[0] || c.type).join(', ') || 'none') };
  } else el = all.find((c) => ['search', 'text', 'textarea'].includes(c.type));
  if (!el) return { ok: false, reason: 'no matching field' };
  if (el.type === 'password') return { ok: false, reason: 'password field' };
  el.focus();
  el.scrollIntoView({ block: 'center' });
  if (el.isContentEditable) {
    el.textContent = target.value;
  } else if (el.tagName === 'SELECT') {
    const value = target.value.toLowerCase();
    const options = [...el.options];
    const option = options.find((o) => clean(o.text).toLowerCase() === value)
      || options.find((o) => clean(o.text).toLowerCase().includes(value));
    if (!option) return { ok: false, reason: 'the choices are: ' + options.map((o) => clean(o.text)).join(', ') };
    el.value = option.value;
  } else {
    const setter = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value')?.set;
    setter ? setter.call(el, target.value) : (el.value = target.value);
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return {
    ok: true,
    label: namesOf(el)[0] || el.tagName,
    value: el.tagName === 'SELECT' ? clean(el.selectedOptions[0]?.text) : el.value ?? el.textContent,
  };
})()
"""

JS_FIND = """
(() => {
  const needle = %NEEDLE%.toLowerCase();
  const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const out = [];
  const walk = document.querySelectorAll('a, button, h1, h2, h3, li, p, span, div, [role=button]');
  for (const el of walk) {
    if (out.length >= 20) break;
    const text = clean(el.innerText);
    if (!text || text.length > 300) continue;
    if (!text.toLowerCase().includes(needle)) continue;
    if ([...el.children].some((c) => clean(c.innerText) === text)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    out.push({ text: text.slice(0, 160), tag: el.tagName.toLowerCase(), href: el.href || null });
  }
  return out;
})()
"""


def read_page(tab: Tab, text_limit: int = 6000) -> dict[str, Any]:
    return evaluate(tab, JS_READ.replace("%TEXT_LIMIT%", str(int(text_limit))))


def click(tab: Tab, text: str | None = None, selector: str | None = None) -> dict[str, Any]:
    """Click, and report whether it started loading a page or brought up a message."""
    target = json.dumps({"text": text or "", "selector": selector or ""})
    evaluate(tab, "1", timeout=8)  # says so at once when the page is waiting for an answer

    def go(page: Page) -> dict[str, Any]:
        found = page.send("Runtime.evaluate", {
            "expression": JS_CLICK.replace("%TARGET%", target), "returnByValue": True, "userGesture": True})
        if found.get("exceptionDetails"):
            raise BrowserError(f"page script failed: {found['exceptionDetails'].get('text')}")
        return found.get("result", {}).get("value") or {"ok": False, "reason": "the page gave no answer"}

    result, loading, note = _act(tab, go)
    return {**result, "loading": loading, "note": note}


def fill(tab: Tab, value: str, label: str | None = None,
         selector: str | None = None) -> dict[str, Any]:
    target = json.dumps({"text": label or "", "selector": selector or "", "value": value})
    return evaluate(tab, JS_FILL.replace("%TARGET%", target))


def find(tab: Tab, needle: str) -> list[dict[str, Any]]:
    return evaluate(tab, JS_FIND.replace("%NEEDLE%", json.dumps(needle))) or []


def press_enter(tab: Tab) -> str:
    """Press Enter in the page. Returns a note about any message box it brought up."""
    def go(page: Page) -> None:
        for event in ("keyDown", "char", "keyUp"):
            page.post("Input.dispatchKeyEvent", {
                "type": event, "key": "Enter", "code": "Enter", "text": "\r",
                "windowsVirtualKeyCode": 13, "nativeVirtualKeyCode": 13,
            })
            time.sleep(0.03)

    return _act(tab, go)[2]


def scroll(tab: Tab, amount: int = 600) -> None:
    evaluate(tab, f"window.scrollBy({{top: {int(amount)}, behavior: 'instant'}}); document.title")


def screenshot(tab: Tab) -> str:
    result = call(tab.ws_url, "Page.captureScreenshot", {"format": "png"}, timeout=20)
    return f"data:image/png;base64,{result.get('data', '')}"


def upload(tab: Tab, paths: list[str], selector: str | None = None) -> dict[str, Any]:
    """Attach local files to a file input, the way a person would pick them."""
    page = Page(tab)
    try:
        root = page.send("DOM.getDocument", {"depth": 1}).get("root", {}).get("nodeId")
        if not root:
            raise BrowserError("could not read the page's DOM")
        node_id = page.send("DOM.querySelector", {
            "nodeId": root, "selector": selector or "input[type=file]"}).get("nodeId")
        if not node_id:
            raise BrowserError("this page has no file input to attach to")
        page.send("DOM.setFileInputFiles", {"nodeId": node_id, "files": paths})
    finally:
        page.close()
    return {"ok": True, "files": [Path(p).name for p in paths]}


def set_download_dir(tab: Tab, directory: str) -> None:
    call(tab.ws_url, "Page.setDownloadBehavior", {"behavior": "allow", "downloadPath": directory})


def handle_dialog(tab: Tab, accept: bool, text: str | None = None) -> None:
    """Answer a blocking JavaScript alert/confirm/prompt."""
    params: dict[str, Any] = {"accept": accept}
    if text is not None:
        params["promptText"] = text
    page = _asking.pop(tab.id, None)
    if page is None:
        call(tab.ws_url, "Page.handleJavaScriptDialog", params, timeout=8)
        return
    try:
        page.send("Page.handleJavaScriptDialog", params, timeout=8)
    finally:
        page.close()
