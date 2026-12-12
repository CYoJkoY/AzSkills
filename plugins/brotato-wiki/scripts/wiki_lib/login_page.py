"""One-shot loopback browser login shared by CLI and MCP."""

from __future__ import annotations

import html
import http.server
import secrets
import sys
import threading
import urllib.parse
import webbrowser

from .api_client import Api
from .errors import CliError
from .session_store import delete_session, save_session
from .settings import PROPERTIES, read_settings, update_settings

LOGIN_PAGE = """<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Brotato Wiki — 登录与配置</title>
<style>
body {{ font: 16px/1.5 system-ui, sans-serif; max-width: 34rem; margin: 3rem auto; padding: 0 1rem; color: #242424; }}
label {{ display: block; margin-top: 1rem; }}
input {{ width: 100%; padding: .65rem; font: inherit; box-sizing: border-box; }}
button {{ margin-top: 1.25rem; padding: .65rem 1.25rem; font: inherit; cursor: pointer; }}
.note {{ color: #555; }} .status {{ padding: .8rem; background: #f2f4f7; border-radius: .5rem; }}
.logout {{ margin-top: .5rem; }}
</style>
<h1>Brotato Wiki login</h1>
<p class="status">{status}</p>
{message}
<form method="post" action="{action}">
<input type="hidden" name="nonce" value="{nonce}">
<label>BotPasswords login name
<input name="user" autocomplete="username" required autofocus></label>
<label>Bot password
<input name="password" type="password" autocomplete="current-password" required></label>
<button name="action" value="login" type="submit">Sign in and save session</button>
</form>
<form class="logout" method="post" action="{action}">
<input type="hidden" name="nonce" value="{nonce}">
<button name="action" value="logout" type="submit">Sign out and remove saved session</button>
</form>
<p class="note">Only the encrypted session is saved; the BotPassword is not stored.</p>
<hr>
<h2>插件配置</h2>
<p class="note">保存后，下一次 CLI 或 MCP 操作立即使用新配置。</p>
<form method="post" action="{action}">
<input type="hidden" name="nonce" value="{nonce}">
{settings_fields}
<button name="action" value="settings" type="submit">保存配置</button>
</form>
</html>
"""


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


def session_status() -> str:
    try:
        api = Api(timeout=10, retries=1)
        if not api.has_saved_session:
            return "No saved login session was found."
        userinfo = api.whoami()
        if userinfo.get("anon") or not userinfo.get("name"):
            return "A saved session exists, but it is expired or no longer authenticated."
        if "blockid" in userinfo:
            return f"Signed in as {html.escape(str(userinfo['name']))}, but the account is blocked."
        if "edit" not in userinfo.get("rights", []):
            return f"Signed in as {html.escape(str(userinfo['name']))}, but the account lacks edit permission."
        return f"Valid session: signed in as {html.escape(str(userinfo['name']))} with edit permission."
    except Exception as error:
        return f"Could not verify the saved session: {html.escape(str(error))}"


class LoginState:
    """Shared state between the loopback HTTP handler and its caller."""

    def __init__(self) -> None:
        self.nonce = secrets.token_urlsafe(24)
        self.done = threading.Event()
        self.port = 0
        self.user: str | None = None
        self.handled = False
        self.logged_out = False
        self.configured = False

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.port}/{self.nonce}/"


def render_login_page(state: LoginState, message: str = "", status: str | None = None) -> bytes:
    values = read_settings()
    fields = "".join(
        f'<label>{html.escape(field["title"])}'
        f'<input type="number" name="{key}" min="{field["minimum"]}" max="{field["maximum"]}" '
        f'step="1" value="{values[key]}" required></label>'
        f'<small class="note">{html.escape(field["description"])}</small>'
        for key, field in PROPERTIES.items()
    )
    return LOGIN_PAGE.format(
        action=f"/{state.nonce}/",
        nonce=html.escape(state.nonce),
        status=status or session_status(),
        message=message,
        settings_fields=fields,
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
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send(400, b"Bad request")
            return
        if length <= 0 or length > 8192:
            self._send(400, b"Bad request")
            return
        fields = urllib.parse.parse_qs(self.rfile.read(length).decode("utf-8"))
        nonce = fields.get("nonce", [""])[0]
        action = fields.get("action", ["login"])[0]
        if nonce != self.state.nonce:
            self._send(400, render_login_page(self.state, "<p><strong>The form expired. Reopen the login tool.</strong></p>"))
            return
        if action == "settings":
            try:
                changes = {key: int(fields.get(key, [""])[0]) for key in PROPERTIES}
                update_settings(changes)
            except (ValueError, CliError, OSError) as error:
                self._send(400, render_login_page(self.state, f"<p><strong>{html.escape(str(error))}</strong></p>"))
                return
            self._send(200, render_login_page(self.state, "<p><strong>配置已保存，下次操作生效。</strong></p>"))
            self.state.configured = True
            self.state.done.set()
            return
        if action == "logout":
            removed = delete_session()
            message = "<p><strong>Saved session removed.</strong></p>" if removed else "<p><strong>No saved session existed.</strong></p>"
            self.state.logged_out = True
            self._send(200, render_login_page(self.state, message, "No saved login session was found."))
            self.state.done.set()
            return
        user = fields.get("user", [""])[0].strip()
        password = fields.get("password", [""])[0]
        if action != "login" or not user or not password:
            self._send(400, render_login_page(self.state, "<p><strong>Choose a valid action and complete both login fields.</strong></p>"))
            return
        try:
            name = login(user, password)
        except (CliError, OSError) as error:
            self._send(400, render_login_page(self.state, f"<p><strong>{html.escape(str(error))}</strong></p>"))
            return
        except Exception as error:  # Report API failures without logging the submitted password.
            self._send(500, render_login_page(self.state, f"<p><strong>{html.escape(str(error))}</strong></p>"))
            return
        self.state.user = name
        self.state.handled = True
        self._send(200, render_login_page(
            self.state,
            f"<p><strong>Signed in as {html.escape(name)}. The encrypted session is saved; you can close this page.</strong></p>",
            f"Valid session: signed in as {html.escape(name)} with edit permission.",
        ))
        self.state.done.set()


def open_login(timeout: int | None = None) -> tuple[str | None, str]:
    if timeout is None:
        timeout = read_settings()["login_timeout"]
    state = LoginState()
    handler = type("BoundLoginHandler", (LoginHandler,), {"state": state})
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    server.timeout = 0.25
    state.port = server.server_address[1]
    worker = threading.Thread(target=server.serve_forever, daemon=True)
    worker.start()
    try:
        if not webbrowser.open(state.url):
            print(
                f"Browser launch failed. Open this local login URL manually while the page is running: {state.url}",
                file=sys.stderr, flush=True,
            )
        if not state.done.wait(timeout):
            raise CliError(f"The login page timed out. Re-run login and open {state.url} in a browser.")
    finally:
        server.shutdown()
        server.server_close()
        worker.join()
    if state.user is None and not state.logged_out and not state.configured:
        raise CliError("Login did not complete.")
    return state.user, state.url
