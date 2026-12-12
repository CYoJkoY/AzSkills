#!/usr/bin/env python3
"""Brotato Wiki CLI backed by a small MediaWiki API client.

This plugin targets one site, so it talks to the MediaWiki API directly with
the Python standard library instead of a general wiki framework. Reads,
drafts, diffs, and previews are read-only. ``publish`` re-fetches the page,
refuses a moved revision unless ``--force`` is given, and saves with the
fetched base timestamp so a concurrent edit is never silently overwritten.
"""

from __future__ import annotations

import argparse
import ctypes
import difflib
import html
import http.client
import http.cookiejar
import http.server
import json
import os
import secrets
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from pathlib import Path

API_URL = "https://brotato.wiki.spellsandguns.com/api.php"
USER_ENV = "BROTATO_WIKI_USER"
PASSWORD_ENV = "BROTATO_WIKI_PASSWORD"
USER_AGENT = "AzSkills-brotato-wiki/2.0 (https://github.com/CYoJkoY/AzSkills)"
SESSION_FILE = Path(os.environ.get("APPDATA", Path.home() / "AppData" / "Roaming")) / "AzSkills" / "BrotatoWiki" / "session.bin"
SESSION_MAGIC = b"AZBW1"
LOGIN_TIMEOUT = 300


class CliError(Exception):
    """A user-facing failure that should exit non-zero without a traceback."""


class ApiError(Exception):
    """An error code returned by the MediaWiki API."""

    def __init__(self, code: str, info: str) -> None:
        super().__init__(f"{code}: {info}")
        self.code = code
        self.info = info


class DataBlob(ctypes.Structure):
    _fields_ = [("size", ctypes.c_uint32), ("data", ctypes.POINTER(ctypes.c_ubyte))]


def _dpapi_libraries():
    if os.name != "nt":
        raise CliError("Persistent sessions require Windows DPAPI.")
    crypt32 = ctypes.WinDLL("crypt32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.LocalFree.argtypes = [ctypes.c_void_p]
    kernel32.LocalFree.restype = ctypes.c_void_p
    return crypt32, kernel32


def _data_blob(value: bytes) -> tuple[DataBlob, object]:
    buffer = ctypes.create_string_buffer(value)
    return DataBlob(len(value), ctypes.cast(buffer, ctypes.POINTER(ctypes.c_ubyte))), buffer


def protect_session(payload: bytes) -> bytes:
    crypt32, kernel32 = _dpapi_libraries()
    source, source_buffer = _data_blob(payload)
    entropy, entropy_buffer = _data_blob(b"AzSkills Brotato Wiki session v1")
    encrypted = DataBlob()
    if not crypt32.CryptProtectData(
        ctypes.byref(source), "AzSkills Brotato Wiki", ctypes.byref(entropy),
        None, None, 0, ctypes.byref(encrypted),
    ):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return ctypes.string_at(encrypted.data, encrypted.size)
    finally:
        kernel32.LocalFree(encrypted.data)


def unprotect_session(payload: bytes) -> bytes:
    crypt32, kernel32 = _dpapi_libraries()
    source, source_buffer = _data_blob(payload)
    entropy, entropy_buffer = _data_blob(b"AzSkills Brotato Wiki session v1")
    decrypted = DataBlob()
    if not crypt32.CryptUnprotectData(
        ctypes.byref(source), None, ctypes.byref(entropy), None, None, 0,
        ctypes.byref(decrypted),
    ):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return ctypes.string_at(decrypted.data, decrypted.size)
    finally:
        kernel32.LocalFree(decrypted.data)


def session_payload(cookies: http.cookiejar.CookieJar) -> bytes:
    now = time.time()
    values = []
    for cookie in cookies:
        if cookie.is_expired(now):
            continue
        values.append({
            "version": cookie.version,
            "name": cookie.name,
            "value": cookie.value,
            "port": cookie.port,
            "port_specified": cookie.port_specified,
            "domain": cookie.domain,
            "domain_specified": cookie.domain_specified,
            "domain_initial_dot": cookie.domain_initial_dot,
            "path": cookie.path,
            "path_specified": cookie.path_specified,
            "secure": cookie.secure,
            "expires": cookie.expires,
            "discard": cookie.discard,
            "rest": cookie._rest,
            "rfc2109": cookie.rfc2109,
        })
    return json.dumps(values, separators=(",", ":")).encode("utf-8")


def restore_cookies(payload: bytes, cookies: http.cookiejar.CookieJar) -> None:
    values = json.loads(payload.decode("utf-8"))
    if not isinstance(values, list):
        raise CliError("The saved wiki session has an invalid format; run logout, then login again.")
    for item in values:
        if not isinstance(item, dict) or not item.get("name") or not item.get("domain"):
            raise CliError("The saved wiki session has an invalid format; run logout, then login again.")
        cookies.set_cookie(http.cookiejar.Cookie(
            version=item["version"], name=item["name"], value=item["value"],
            port=item["port"], port_specified=item["port_specified"],
            domain=item["domain"], domain_specified=item["domain_specified"],
            domain_initial_dot=item["domain_initial_dot"], path=item["path"],
            path_specified=item["path_specified"], secure=item["secure"],
            expires=item["expires"], discard=item["discard"], comment=None,
            comment_url=None, rest=item.get("rest", {}), rfc2109=item["rfc2109"],
        ))


def save_session(cookies: http.cookiejar.CookieJar) -> None:
    encrypted = SESSION_MAGIC + protect_session(session_payload(cookies))
    SESSION_FILE.parent.mkdir(parents=True, exist_ok=True)
    temporary = SESSION_FILE.with_name(f"{SESSION_FILE.name}.{secrets.token_hex(6)}.tmp")
    try:
        temporary.write_bytes(encrypted)
        temporary.replace(SESSION_FILE)
    finally:
        temporary.unlink(missing_ok=True)


def load_session(cookies: http.cookiejar.CookieJar) -> bool:
    if not SESSION_FILE.is_file():
        return False
    try:
        stored = SESSION_FILE.read_bytes()
        if not stored.startswith(SESSION_MAGIC):
            raise CliError("The saved wiki session is invalid; run logout, then login again.")
        restore_cookies(unprotect_session(stored[len(SESSION_MAGIC):]), cookies)
    except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError) as error:
        raise CliError(f"Cannot read the saved wiki session: {error}") from error
    return True


def delete_session() -> bool:
    try:
        SESSION_FILE.unlink()
    except FileNotFoundError:
        return False
    return True


class Api:
    """Minimal MediaWiki API client for a single site with a cookie session."""

    def __init__(self, url: str = API_URL) -> None:
        self.url = url
        self.cookies = http.cookiejar.CookieJar()
        self.has_saved_session = load_session(self.cookies)
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(self.cookies)
        )
        self.token: str | None = None

    def request(self, params: dict[str, object], *, post: bool = False) -> dict:
        payload = {"format": "json", "formatversion": "2", **params}
        encoded = urllib.parse.urlencode(payload, doseq=True).encode("utf-8")
        if post:
            url, data = self.url, encoded
        else:
            url, data = f"{self.url}?{encoded.decode('ascii')}", None
        attempts = 1 if params.get("action") in {"edit", "login"} else 3
        for attempt in range(1, attempts + 1):
            try:
                return self._send(url, data)
            except (urllib.error.URLError, OSError, http.client.HTTPException) as error:
                retryable = not isinstance(error, urllib.error.HTTPError) or error.code in {429, 502, 503, 504}
                if attempt == attempts or not retryable:
                    hint = "; re-read the page before retrying" if params.get("action") == "edit" else ""
                    reason = getattr(error, "reason", str(error))
                    raise CliError(f"cannot reach {self.url}: {reason}{hint}") from error
                time.sleep(attempt)
        raise AssertionError("unreachable")

    def _send(self, url: str, data: bytes | None) -> dict:
        req = urllib.request.Request(url, data=data, headers={"User-Agent": USER_AGENT})
        with self.opener.open(req, timeout=60) as response:
            raw = response.read().decode("utf-8")
        try:
            body = json.loads(raw)
        except json.JSONDecodeError as error:
            raise CliError(f"the wiki API returned invalid JSON: {error}") from error
        if "error" in body:
            raise ApiError(body["error"].get("code", "error"), body["error"].get("info", ""))
        return body

    def query(self, **params: object) -> dict:
        return self.request({"action": "query", **params}).get("query", {})

    def siteinfo(self) -> dict:
        return self.query(meta="siteinfo", siprop="general")["general"]

    def login(self, user: str, password: str) -> None:
        token = self.request(
            {"action": "query", "meta": "tokens", "type": "login"}, post=True
        )["query"]["tokens"]["logintoken"]
        result = self.request(
            {"action": "login", "lgname": user, "lgpassword": password, "lgtoken": token},
            post=True,
        ).get("login", {})
        if result.get("result") != "Success":
            reason = f"{result.get('result', 'unknown')} {result.get('reason', '')}".strip()
            raise CliError(f"login failed: {reason}")
        self.token = None

    def whoami(self) -> dict:
        return self.query(meta="userinfo", uiprop="rights|groups|blockinfo")["userinfo"]

    def csrf(self) -> str:
        if self.token is None:
            self.token = self.request(
                {"action": "query", "meta": "tokens", "type": "csrf"}, post=True
            )["query"]["tokens"]["csrftoken"]
        return self.token

    def page(self, title: str) -> dict:
        data = self.query(
            titles=title,
            prop="revisions",
            rvprop="ids|timestamp|content",
            rvslots="main",
        )
        page = data["pages"][0]
        if page.get("invalid"):
            raise CliError(f"Invalid page title: {title}")
        return page

    def entries(self, params: dict[str, object], *, key: str, page_property: bool = False, limit: int | None = None) -> list[dict]:
        items: list[dict] = []
        continuation: dict[str, object] = {}
        while True:
            result = self.request({"action": "query", **params, **continuation})
            data = result["query"]
            if page_property:
                page = data["pages"][0]
                if page.get("invalid") or page.get("missing"):
                    raise CliError(f"Page does not exist or has an invalid title: {params['titles']}")
                data = page
            items.extend(data.get(key, []))
            continuation = result.get("continue", {})
            if not continuation or (limit is not None and len(items) >= limit):
                return items if limit is None else items[:limit]


def require_title(args: argparse.Namespace) -> str:
    if not args.title:
        raise CliError("This command needs --title.")
    return args.title


def require_path(args: argparse.Namespace) -> Path:
    if not args.path:
        raise CliError("This command needs --path.")
    return Path(args.path)


def read_draft(path: Path) -> str:
    if not path.is_file():
        raise CliError(f"Draft not found: {path}")
    return path.read_text(encoding="utf-8-sig")


def existing_page(api: Api, title: str) -> dict:
    page = api.page(title)
    if page.get("missing"):
        raise CliError(f"Page does not exist: {title}")
    return page


def revision_of(page: dict) -> tuple[int, str]:
    if not page.get("revisions"):
        raise CliError(f"Revision unavailable: {page['title']}")
    rev = page["revisions"][0]
    return rev["revid"], rev["timestamp"]


def page_text(page: dict) -> str:
    revision_of(page)
    slot = page["revisions"][0].get("slots", {}).get("main", {})
    if "content" not in slot:
        raise CliError(f"Page content unavailable: {page['title']}")
    return slot["content"]


def cmd_info(_: argparse.Namespace) -> int:
    info = Api().siteinfo()
    print(f"site: {info['sitename']}")
    print(f"generator: {info['generator']}")
    print(f"lang: {info['lang']}  server: {info['server']}")
    return 0


def cmd_check(_: argparse.Namespace) -> int:
    sys.stdout.reconfigure(line_buffering=True)
    sys.stderr.reconfigure(line_buffering=True)
    print(f"python: {sys.version.split()[0]}")
    print("transport: standard-library MediaWiki API client")

    api = Api()
    try:
        info = api.siteinfo()
    except (CliError, ApiError) as error:
        print(f"wiki api: unavailable ({error})", file=sys.stderr)
        return 1
    print(f"wiki api: reachable ({info['sitename']}; {info['generator']})")

    userinfo = None
    if api.has_saved_session is True:
        try:
            userinfo = api.whoami()
        except (CliError, ApiError):
            pass
    user = os.environ.get(USER_ENV)
    password = os.environ.get(PASSWORD_ENV)
    if not userinfo and (not user or not password):
        print(f"credentials: incomplete; set both {USER_ENV} and {PASSWORD_ENV}", file=sys.stderr)
        return 2

    if not userinfo:
        try:
            api.login(user, password)
            userinfo = api.whoami()
        except (CliError, ApiError) as error:
            print(f"login: failed ({error})", file=sys.stderr)
            return 1

    if userinfo.get("anon") or not userinfo.get("name"):
        print("login: failed (the API did not confirm an authenticated session)", file=sys.stderr)
        return 1

    print(f"login: successful as {userinfo['name']}" + (" (saved session)" if api.has_saved_session is True else ""))
    rights = set(userinfo.get("rights", []))
    can_edit = "edit" in rights
    print(f"edit right: {'yes' if can_edit else 'no'}")
    print(f"create-page right: {'yes' if 'createpage' in rights else 'no'}")
    if "blockid" in userinfo:
        print("publish check: unavailable; this account is blocked", file=sys.stderr)
        return 1
    if not can_edit:
        print("publish check: unavailable; this account lacks the edit right", file=sys.stderr)
        return 1

    print("publish check: ready; no wiki page was changed")
    return 0


def cmd_search(args: argparse.Namespace) -> int:
    if not args.title:
        raise CliError("search needs a query as the title argument.")
    found = Api().entries(
        {"list": "search", "srsearch": args.title, "srlimit": min(args.limit, 500)},
        key="search", limit=args.limit,
    )
    for item in found:
        print(item["title"])
    if not found:
        print("No pages matched.", file=sys.stderr)
    return 0


def cmd_get(args: argparse.Namespace) -> int:
    page = existing_page(Api(), require_title(args))
    revid, timestamp = revision_of(page)
    print(f"<!-- {page['title']} revid={revid} timestamp={timestamp} -->")
    print(page_text(page))
    return 0


def cmd_history(args: argparse.Namespace) -> int:
    title = require_title(args)
    revisions = Api().entries(
        {"titles": title, "prop": "revisions", "rvprop": "ids|timestamp|user|comment", "rvlimit": min(args.limit, 500)},
        key="revisions", page_property=True, limit=args.limit,
    )
    for rev in revisions:
        print(f"{rev['revid']}\t{rev['timestamp']}\t{rev.get('user', '')}\t{rev.get('comment', '')}")
    return 0


def cmd_templates(args: argparse.Namespace) -> int:
    templates = Api().entries(
        {"titles": require_title(args), "prop": "templates", "tllimit": "max"},
        key="templates", page_property=True,
    )
    for name in sorted({tpl["title"] for tpl in templates}):
        print(name)
    return 0


def cmd_download(args: argparse.Namespace) -> int:
    page = existing_page(Api(), require_title(args))
    revid, timestamp = revision_of(page)
    target = require_path(args)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(page_text(page), encoding="utf-8", newline="\n")
    print(f"Saved {page['title']} revid={revid} timestamp={timestamp} -> {target}")
    return 0


def cmd_diff(args: argparse.Namespace) -> int:
    page = existing_page(Api(), require_title(args))
    draft = read_draft(require_path(args))
    diff = difflib.unified_diff(
        page_text(page).splitlines(keepends=True),
        draft.splitlines(keepends=True),
        fromfile=f"live:{page['title']}@{page['revisions'][0]['revid']}",
        tofile="draft",
    )
    print("".join(diff))
    return 0


def cmd_preview(args: argparse.Namespace) -> int:
    draft = read_draft(require_path(args))
    response = Api().request(
        {
            "action": "parse",
            "text": draft,
            "title": require_title(args),
            "contentmodel": "wikitext",
            "prop": "text|categories",
            "disablelimitreport": "1",
        },
        post=True,
    )
    parsed = response["parse"]
    for module, warning in response.get("warnings", {}).items():
        warning_text = warning.get("warnings", warning.get("*", module)) if isinstance(warning, dict) else warning
        print(f"warning: {warning_text}", file=sys.stderr)
    text = parsed.get("text", "")
    print(text if isinstance(text, str) else text.get("*", ""))
    return 0


def cmd_publish(args: argparse.Namespace) -> int:
    if not args.summary:
        raise CliError("publish requires --summary describing what changed and why.")
    title = require_title(args)
    draft = read_draft(require_path(args))
    api = Api()
    authenticated = False
    if api.has_saved_session is True:
        try:
            authenticated = not api.whoami().get("anon")
        except (CliError, ApiError):
            pass
    user = os.environ.get(USER_ENV)
    password = os.environ.get(PASSWORD_ENV)
    if not authenticated:
        if not user or not password:
            raise CliError(f"No valid saved session. Run `wiki.ps1 login` or set both {USER_ENV} and {PASSWORD_ENV}.")
        api.login(user, password)
    base = args.base
    page = api.page(title)

    params: dict[str, object] = {
        "action": "edit",
        "title": title,
        "text": draft,
        "summary": args.summary,
        "bot": "1",
        "assert": "user",
        "maxlag": 5,
    }
    if page.get("missing"):
        if base and not args.force:
            raise CliError("Page no longer exists; re-fetch and review before recreating it.")
        params["createonly"] = "1"
    else:
        revid, timestamp = revision_of(page)
        if base is not None and revid != base and not args.force:
            raise CliError(
                f"Revision moved: draft base {base}, live {revid}. Re-fetch, re-apply, and review; "
                "use --force only after confirming the intent still holds."
            )
        params["basetimestamp"] = timestamp
        params["baserevid"] = revid
        params["nocreate"] = "1"

    params["token"] = api.csrf()
    result = api.request(params, post=True).get("edit", {})
    if result.get("result") != "Success":
        detail = f"{result.get('result', 'unknown')} {result.get('info', '')}".strip()
        raise CliError(f"save failed: {detail}")
    saved = api.page(result.get("title", title))
    saved_revision, _ = revision_of(saved)
    expected_revision = result.get("newrevid", result.get("oldrevid"))
    if not expected_revision or saved_revision != expected_revision or page_text(saved) != draft:
        raise CliError("Save returned success, but the re-read differs; inspect the live page before retrying.")
    print(f"saved {saved['title']} revid={saved_revision}")
    return 0


def login(user: str, password: str) -> str:
    api = Api()
    api.login(user, password)
    userinfo = api.whoami()
    if userinfo.get("anon") or not userinfo.get("name") or "blockid" in userinfo:
        raise CliError("Login did not produce an authenticated, unblocked account.")
    if "edit" not in userinfo.get("rights", []):
        raise CliError("This account lacks the edit right; no session was saved.")
    save_session(api.cookies)
    return str(userinfo["name"])


LOGIN_PAGE = """<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Brotato Wiki login</title>
<style>
body {{ font: 16px/1.5 system-ui, sans-serif; max-width: 32rem; margin: 3rem auto; padding: 0 1rem; }}
label {{ display: block; margin-top: 1rem; }}
input {{ width: 100%; padding: .5rem; font: inherit; box-sizing: border-box; }}
button {{ margin-top: 1.5rem; padding: .5rem 1.25rem; font: inherit; }}
p.note {{ color: #555; }}
</style>
<h1>Brotato Wiki login</h1>
<p class="note">Use a BotPasswords login name (<code>User@Label</code>) and its
bot password. Only the resulting session is saved, encrypted for this Windows
user; the password is not stored.</p>
{message}
<form method="post" action="{action}">
<input type="hidden" name="nonce" value="{nonce}">
<label>BotPasswords login name
<input name="user" autocomplete="username" required autofocus></label>
<label>Bot password
<input name="password" type="password" autocomplete="current-password" required></label>
<button type="submit">Sign in and save session</button>
</form>
</html>
"""


class LoginState:
    """Shared result between the HTTP handler and the caller waiting on the page."""

    def __init__(self) -> None:
        self.nonce = secrets.token_urlsafe(24)
        self.done = threading.Event()
        self.port = 0
        self.user: str | None = None
        self.handled = False

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.port}/{self.nonce}/"


def render_login_page(state: LoginState, message: str = "") -> bytes:
    return LOGIN_PAGE.format(
        action=f"/{state.nonce}/",
        nonce=html.escape(state.nonce),
        message=message,
    ).encode("utf-8")


class LoginHandler(http.server.BaseHTTPRequestHandler):
    state: LoginState

    def log_message(self, format: str, *args: object) -> None:
        pass

    def _local(self) -> bool:
        host = self.headers.get("Host", "")
        return self.client_address[0] == "127.0.0.1" and host == f"127.0.0.1:{self.state.port}"

    def _send(self, status: int, body: bytes) -> None:
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        if not self._local() or self.path != f"/{self.state.nonce}/":
            self._send(404, b"Not found")
            return
        self._send(200, render_login_page(self.state))

    def do_POST(self) -> None:
        if not self._local() or self.path != f"/{self.state.nonce}/":
            self._send(404, b"Not found")
            return
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 8192:
            self._send(400, b"Bad request")
            return
        fields = urllib.parse.parse_qs(self.rfile.read(length).decode("utf-8"))
        nonce = fields.get("nonce", [""])[0]
        user = fields.get("user", [""])[0].strip()
        password = fields.get("password", [""])[0]
        if nonce != self.state.nonce:
            self._send(400, render_login_page(self.state, "<p><strong>The form expired. Reopen the login tool.</strong></p>"))
            return
        if not user or not password:
            self._send(400, render_login_page(self.state, "<p><strong>Both fields are required.</strong></p>"))
            return
        try:
            name = login(user, password)
        except (CliError, OSError) as error:
            self._send(400, render_login_page(self.state, f"<p><strong>{html.escape(str(error))}</strong></p>"))
            return
        except Exception as error:  # noqa: BLE001 - report API failures without leaking details
            self._send(500, render_login_page(self.state, f"<p><strong>{html.escape(str(error))}</strong></p>"))
            return
        self.state.user = name
        self.state.handled = True
        self._send(200, render_login_page(self.state, f"<p><strong>Signed in as {html.escape(name)}. The encrypted session is saved; you can close this page.</strong></p>"))
        self.state.done.set()


def open_login() -> tuple[str, str]:
    state = LoginState()
    handler = type("BoundLoginHandler", (LoginHandler,), {"state": state})
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    state.port = server.server_address[1]
    worker = threading.Thread(target=server.serve_forever, daemon=True)
    worker.start()
    try:
        webbrowser.open(state.url)
        if not state.done.wait(LOGIN_TIMEOUT):
            raise CliError(f"The login page timed out. Open {state.url} and try again.")
    finally:
        server.shutdown()
        server.server_close()
        worker.join()
    if state.user is None:
        raise CliError("Login did not complete.")
    return state.user, state.url


def cmd_login(_: argparse.Namespace) -> int:
    user, _ = open_login()
    print(f"saved encrypted session for {user}")
    return 0


def cmd_logout(_: argparse.Namespace) -> int:
    if delete_session():
        print("saved wiki session removed")
    else:
        print("no saved wiki session")
    return 0


COMMANDS = {
    "login": cmd_login,
    "logout": cmd_logout,
    "info": cmd_info,
    "check": cmd_check,
    "search": cmd_search,
    "get": cmd_get,
    "history": cmd_history,
    "templates": cmd_templates,
    "download": cmd_download,
    "diff": cmd_diff,
    "preview": cmd_preview,
    "publish": cmd_publish,
}


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="wiki", description="Brotato Wiki CLI over the MediaWiki API."
    )
    parser.add_argument("--command", required=True, choices=sorted(COMMANDS))
    parser.add_argument("--title")
    parser.add_argument("--path")
    parser.add_argument("--limit", type=int, default=10)
    parser.add_argument("--summary")
    parser.add_argument("--base", type=int)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args(argv)
    if args.limit < 1:
        parser.error("--limit must be positive")
    return args


def main(argv: list[str]) -> int:
    args = parse_args(argv)
    try:
        return COMMANDS[args.command](args)
    except CliError as error:
        print(f"error: {error}", file=sys.stderr)
        return 2
    except ApiError as error:
        print(f"wiki api error: {error}", file=sys.stderr)
        return 1
    except OSError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
