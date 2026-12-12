#!/usr/bin/env python3
"""Stdio MCP server exposing the Brotato Wiki browser login.

The ``wiki_login`` tool starts a one-shot page on this machine's loopback
interface. The page submits the BotPasswords login name and password to this
process, which authenticates through the MediaWiki API and saves the session
with the same DPAPI encryption as ``wiki.py login``. Only loopback clients can
reach the page, each run uses a fresh URL nonce, and the password is never
written to disk or echoed back.
"""

from __future__ import annotations

import html
import http.server
import json
import secrets
import sys
import threading
import urllib.parse
import webbrowser

from wiki import Api, CliError, save_session

PROTOCOL_VERSION = "2024-11-05"
LOGIN_TIMEOUT = 300

TOOL = {
    "name": "wiki_login",
    "description": (
        "Open a local login page for Brotato Wiki. Sign in there with a "
        "BotPasswords name and password; the saved session is encrypted with "
        "Windows DPAPI for later CLI use."
    ),
    "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
}

PAGE = """<!doctype html>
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
    """Shared result between the HTTP handler and the MCP tool call."""

    def __init__(self) -> None:
        self.nonce = secrets.token_urlsafe(24)
        self.done = threading.Event()
        self.port = 0
        self.error: str | None = None
        self.user: str | None = None
        self.handled = False

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.port}/{self.nonce}/"


def _page(state: LoginState, message: str = "") -> bytes:
    return PAGE.format(
        action=f"/{state.nonce}/",
        nonce=html.escape(state.nonce),
        message=message,
    ).encode("utf-8")


def _login(user: str, password: str) -> str:
    api = Api()
    api.login(user, password)
    userinfo = api.whoami()
    if userinfo.get("anon") or not userinfo.get("name") or "blockid" in userinfo:
        raise CliError("Login did not produce an authenticated, unblocked account.")
    if "edit" not in userinfo.get("rights", []):
        raise CliError("This account lacks the edit right; no session was saved.")
    save_session(api.cookies)
    return str(userinfo["name"])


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
        self._send(200, _page(self.state))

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
            self._send(400, _page(self.state, "<p><strong>The form expired. Reopen the login tool.</strong></p>"))
            return
        if not user or not password:
            self._send(400, _page(self.state, "<p><strong>Both fields are required.</strong></p>"))
            return
        try:
            name = _login(user, password)
        except (CliError, OSError) as error:
            self._send(400, _page(self.state, f"<p><strong>{html.escape(str(error))}</strong></p>"))
            return
        except Exception as error:  # noqa: BLE001 - report API failures without leaking details
            self._send(500, _page(self.state, f"<p><strong>{html.escape(str(error))}</strong></p>"))
            return
        self.state.user = name
        self.state.handled = True
        self._send(200, _page(self.state, f"<p><strong>Signed in as {html.escape(name)}. The encrypted session is saved; you can close this page.</strong></p>"))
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
        raise CliError(state.error or "Login did not complete.")
    return state.user, state.url


def respond(id: object, result: object) -> None:
    sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": id, "result": result}) + "\n")
    sys.stdout.flush()


def fail(id: object, code: int, message: str) -> None:
    sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}}) + "\n")
    sys.stdout.flush()


def handle(request: dict) -> None:
    id = request.get("id")
    method = request.get("method")
    if method in {"notifications/initialized", "notifications/cancelled"}:
        return
    if method == "initialize":
        respond(id, {
            "protocolVersion": PROTOCOL_VERSION,
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "brotato-wiki", "version": "2.2.0"},
        })
    elif method == "ping":
        respond(id, {})
    elif method == "tools/list":
        respond(id, {"tools": [TOOL]})
    elif method == "tools/call":
        params = request.get("params") or {}
        if params.get("name") != TOOL["name"]:
            respond(id, {"content": [{"type": "text", "text": "Unknown tool."}], "isError": True})
            return
        try:
            user, _ = open_login()
        except (CliError, OSError) as error:
            respond(id, {"content": [{"type": "text", "text": str(error)}], "isError": True})
            return
        respond(id, {"content": [{"type": "text", "text": f"Saved an encrypted Brotato Wiki session for {user}."}], "isError": False})
    elif id is not None:
        fail(id, -32601, "Method not found.")


def main() -> int:
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            request = json.loads(line)
        except json.JSONDecodeError:
            continue
        if isinstance(request, dict):
            handle(request)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
