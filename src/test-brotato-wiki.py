"""Offline behavior tests for the standard-library Brotato Wiki transport."""

import ast
import contextlib
import http.server
import importlib.util
import io
import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.parse
from pathlib import Path
from unittest.mock import Mock, patch

SCRIPT = Path(__file__).resolve().parents[1] / "plugins/brotato-wiki/scripts/wiki.py"
sys.path.insert(0, str(SCRIPT.parent))
SPEC = importlib.util.spec_from_file_location("wiki", SCRIPT)
wiki = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(wiki)
MCP_SCRIPT = SCRIPT.with_name("mcp_server.py")
MCP_SPEC = importlib.util.spec_from_file_location("mcp_server", MCP_SCRIPT)
mcp = importlib.util.module_from_spec(MCP_SPEC)
sys.modules["mcp_server"] = mcp
MCP_SPEC.loader.exec_module(mcp)


def page(text="old", revid=42):
    return {"title": "Weapons", "revisions": [{
        "revid": revid, "timestamp": "2026-12-12T00:00:00Z",
        "slots": {"main": {"content": text}},
    }]}


class TransportTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {
            wiki.USER_ENV: "User@AzSkills", wiki.PASSWORD_ENV: "test-secret",
        }, clear=True)
        self.env.start()
        self.addCleanup(self.env.stop)
        self.client = Mock()
        self.client.siteinfo.return_value = {"sitename": "Brotato Wiki", "generator": "MediaWiki 1.43"}
        self.client.whoami.return_value = {"name": "User", "rights": ["edit", "createpage"]}
        self.factory = patch.object(wiki, "Api", return_value=self.client)
        self.factory.start()
        self.addCleanup(self.factory.stop)

    def run_command(self, command, *options):
        output, errors = io.StringIO(), io.StringIO()
        output.reconfigure = Mock()
        errors.reconfigure = Mock()
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(errors):
            result = wiki.main(["--command", command, *options])
        return result, output.getvalue(), errors.getvalue()

    def publish(self, *options):
        with patch.object(wiki, "read_draft", return_value="new土豆"):
            return self.run_command("publish", "--title", "Weapons", "--path", "draft", "--summary", "Fix value", *options)

    def test_check_ready_never_edits(self):
        result, output, _ = self.run_command("check")
        self.assertEqual(result, 0)
        self.assertIn("successful as User", output)
        self.assertIn("create-page right: yes", output)
        self.client.request.assert_not_called()

    def test_check_incomplete_credentials(self):
        del os.environ[wiki.PASSWORD_ENV]
        self.assertEqual(self.run_command("check")[0], 2)
        self.client.login.assert_not_called()

    def test_check_reuses_saved_session(self):
        self.client.has_saved_session = True
        result, output, _ = self.run_command("check")
        self.assertEqual(result, 0)
        self.assertIn("successful as User (saved session)", output)
        self.client.login.assert_not_called()


    def test_check_failed_login(self):
        self.client.login.side_effect = wiki.CliError("incorrect credentials")
        self.assertEqual(self.run_command("check")[0], 1)

    def test_check_anonymous_lacks_right_or_blocked(self):
        for identity in ({"anon": True}, {"name": "User", "rights": []},
                         {"name": "User", "rights": ["edit"], "blockid": 1}):
            with self.subTest(identity=identity):
                self.client.whoami.return_value = identity
                self.assertEqual(self.run_command("check")[0], 1)

    def test_check_network_failure(self):
        self.client.siteinfo.side_effect = wiki.CliError("offline")
        self.assertEqual(self.run_command("check")[0], 1)

    def test_publish_sends_server_conflict_protection_and_verifies(self):
        self.client.page.side_effect = [page(), page("new土豆", 43)]
        self.client.csrf.return_value = "csrf"
        self.client.request.return_value = {"edit": {"result": "Success", "title": "Weapons", "newrevid": 43}}
        self.assertEqual(self.publish("--base", "42")[0], 0)
        params = self.client.request.call_args.args[0]
        self.assertEqual(params["baserevid"], 42)
        self.assertEqual(params["basetimestamp"], "2026-12-12T00:00:00Z")
        self.assertEqual(params["assert"], "user")
        self.assertEqual(params["nocreate"], "1")
        self.assertEqual(params["token"], "csrf")
        self.assertEqual(params["text"], "new土豆")

    def test_publish_reuses_saved_session(self):
        self.client.has_saved_session = True
        self.client.page.side_effect = [page(), page("new土豆", 43)]
        self.client.csrf.return_value = "csrf"
        self.client.request.return_value = {"edit": {"result": "Success", "title": "Weapons", "newrevid": 43}}
        self.assertEqual(self.publish("--base", "42")[0], 0)
        self.client.login.assert_not_called()


    def test_stale_base_refuses_before_write(self):
        self.client.page.return_value = page()
        self.assertEqual(self.publish("--base", "41")[0], 2)
        self.client.request.assert_not_called()

    def test_force_keeps_concurrent_edit_protection(self):
        self.client.page.side_effect = [page(), page("new土豆", 43)]
        self.client.request.return_value = {"edit": {"result": "Success", "newrevid": 43}}
        self.assertEqual(self.publish("--base", "41", "--force")[0], 0)
        self.assertEqual(self.client.request.call_args.args[0]["baserevid"], 42)

    def test_create_only_and_deleted_draft(self):
        self.client.page.return_value = {"missing": True, "title": "Weapons"}
        self.assertEqual(self.publish("--base", "42")[0], 2)
        self.client.request.assert_not_called()
        self.client.page.side_effect = [{"missing": True, "title": "Weapons"}, page("new土豆", 43)]
        self.client.request.return_value = {"edit": {"result": "Success", "newrevid": 43}}
        self.assertEqual(self.publish()[0], 0)
        params = self.client.request.call_args.args[0]
        self.assertEqual(params["createonly"], "1")
        self.assertNotIn("basetimestamp", params)

    def test_server_conflict_and_readback_mismatch_are_failures(self):
        self.client.page.return_value = page()
        self.client.request.side_effect = wiki.ApiError("editconflict", "Changed")
        self.assertEqual(self.publish()[0], 1)
        self.client.request.side_effect = None
        self.client.request.return_value = {"edit": {"result": "Success", "newrevid": 43}}
        self.assertEqual(self.publish()[0], 2)

    def test_publish_summary_required(self):
        self.assertEqual(self.run_command("publish")[0], 2)
        self.client.login.assert_not_called()

    def test_get_download_diff_preview(self):
        self.client.page.return_value = page()
        self.assertIn("revid=42", self.run_command("get", "--title", "Weapons")[1])
        target = Mock()
        with patch.object(wiki, "require_path", return_value=target):
            self.assertEqual(self.run_command("download", "--title", "Weapons")[0], 0)
        target.write_text.assert_called_once_with("old", encoding="utf-8", newline="\n")
        with patch.object(wiki, "read_draft", return_value="new"):
            self.assertIn("+new", self.run_command("diff", "--title", "Weapons", "--path", "draft")[1])
            self.client.request.return_value = {"parse": {"text": "<p>new</p>"}}
            self.assertIn("<p>new</p>", self.run_command("preview", "--title", "Weapons", "--path", "draft")[1])
            self.assertEqual(self.client.request.call_args.args[0]["action"], "parse")


class ApiTests(unittest.TestCase):
    def test_only_standard_library_imports(self):
        for node in ast.walk(ast.parse(SCRIPT.read_text(encoding="utf-8"))):
            modules = []
            if isinstance(node, ast.Import):
                modules = [alias.name for alias in node.names]
            elif isinstance(node, ast.ImportFrom):
                modules = [node.module]
            for name in modules:
                self.assertIn(name.split(".")[0], sys.stdlib_module_names)

    def test_api_error_and_invalid_json(self):
        for raw, error_type in ((b'{"error":{"code":"badtoken","info":"Expired"}}', wiki.ApiError),
                                (b'<html>Unavailable</html>', wiki.CliError)):
            with self.subTest(raw=raw):
                api = wiki.Api()
                response = Mock()
                response.__enter__ = Mock(return_value=response)
                response.__exit__ = Mock(return_value=False)
                response.read.return_value = raw
                api.opener.open = Mock(return_value=response)
                with self.assertRaises(error_type):
                    api.request({"action": "query"})

    def test_continuation_for_lists_and_templates(self):
        for prop in (False, True):
            with self.subTest(page_property=prop):
                api = wiki.Api()
                key = "templates" if prop else "search"
                def response(items, **extra):
                    data = {key: items}
                    return {"query": {"pages": [data]} if prop else data, **extra}
                api.request = Mock(side_effect=[
                    response([{"title": "A"}], **{"continue": {"continue": "||", "tlcontinue": "next"}}),
                    response([{"title": "B"}]),
                ])
                self.assertEqual(len(api.entries({"titles": "Weapons"}, key=key, page_property=prop)), 2)
                self.assertEqual(api.request.call_args.args[0]["tlcontinue"], "next")

    def test_read_retries_but_edit_and_login_never_retry(self):
        for action, attempts in (("query", 3), ("edit", 1), ("login", 1)):
            with self.subTest(action=action):
                api = wiki.Api()
                api._send = Mock(side_effect=urllib.error.URLError("TLS EOF"))
                with patch.object(wiki.time, "sleep"), self.assertRaises(wiki.CliError):
                    api.request({"action": action}, post=True)
                self.assertEqual(api._send.call_count, attempts)

    def test_cookie_login_token_and_utf8_post(self):
        received = []
        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                params = urllib.parse.parse_qs(self.rfile.read(int(self.headers["Content-Length"])).decode())
                received.append((params, self.headers.get("Cookie")))
                if params["action"] == ["login"]:
                    body = {"login": {"result": "Success"}}
                elif params["action"] == ["edit"]:
                    body = {"edit": {"result": "Success", "newrevid": 43}}
                else:
                    token_type = params["type"][0]
                    body = {"query": {"tokens": {token_type + "token": "token+\\"}}}
                self.send_response(200)
                self.send_header("Set-Cookie", "session=present; Path=/")
                self.end_headers()
                self.wfile.write(json.dumps(body).encode())

        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            api = wiki.Api(f"http://127.0.0.1:{server.server_port}/api.php")
            api.login("User@AzSkills", "secret")
            api.request({"action": "edit", "text": "土豆&+", "token": api.csrf()}, post=True)
            self.assertEqual(received[1][0]["lgtoken"], ["token+\\"])
            self.assertEqual(received[1][1], "session=present")
            self.assertEqual(received[-1][0]["text"], ["土豆&+"])
            self.assertEqual(received[-1][1], "session=present")
        finally:
            server.shutdown()
            server.server_close()
            worker.join()

    def test_encrypted_session_round_trip_and_logout(self):
        cookie = wiki.http.cookiejar.Cookie(
            version=0, name="session", value="secret-cookie", port=None,
            port_specified=False, domain=".example.test", domain_specified=True,
            domain_initial_dot=True, path="/", path_specified=True, secure=True,
            expires=None, discard=True, comment=None, comment_url=None,
            rest={"HttpOnly": None}, rfc2109=False,
        )
        source = wiki.http.cookiejar.CookieJar()
        source.set_cookie(cookie)
        destination = wiki.http.cookiejar.CookieJar()
        with tempfile.TemporaryDirectory() as directory, \
                patch.object(wiki, "SESSION_FILE", Path(directory) / "session.bin"), \
                patch.object(wiki, "protect_session", side_effect=lambda value: value[::-1]), \
                patch.object(wiki, "unprotect_session", side_effect=lambda value: value[::-1]):
            wiki.save_session(source)
            self.assertNotIn(b"secret-cookie", wiki.SESSION_FILE.read_bytes())
            self.assertTrue(wiki.load_session(destination))
            self.assertEqual(next(iter(destination)).value, "secret-cookie")
            self.assertTrue(wiki.delete_session())
            self.assertFalse(wiki.load_session(wiki.http.cookiejar.CookieJar()))


class LoginServerTests(unittest.TestCase):
    def start(self, login):
        state = wiki.LoginState()
        handler = type("TestLoginHandler", (wiki.LoginHandler,), {"state": state})
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        state.port = server.server_address[1]
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        self.addCleanup(server.server_close)
        self.addCleanup(worker.join)
        self.addCleanup(server.shutdown)
        patcher = patch.object(wiki, "login", side_effect=login)
        patcher.start()
        self.addCleanup(patcher.stop)
        return state, server

    def request(self, server, path, data=None):
        body = urllib.parse.urlencode(data).encode() if data is not None else None
        req = urllib.request.Request(f"http://127.0.0.1:{server.server_address[1]}{path}", data=body)
        try:
            with urllib.request.urlopen(req) as response:
                return response.status, response.read().decode()
        except urllib.error.HTTPError as error:
            with error:
                return error.code, error.read().decode()

    def test_page_nonce_and_login_saves_once(self):
        state, server = self.start(lambda name, password: "User")
        self.assertEqual(self.request(server, "/wrong/")[0], 404)
        status, page = self.request(server, f"/{state.nonce}/")
        self.assertEqual(status, 200)
        self.assertIn('name="nonce"', page)
        self.assertNotIn("secret", page)
        status, page = self.request(server, f"/{state.nonce}/", {
            "nonce": state.nonce, "user": "User@AzSkills", "password": "secret",
        })
        self.assertEqual(status, 200)
        self.assertIn("Signed in as User", page)
        self.assertTrue(state.handled)
        self.assertNotIn("secret", page)

    def test_wrong_nonce_and_missing_fields_do_not_log_in(self):
        state, server = self.start(lambda name, password: "User")
        self.assertEqual(self.request(server, f"/{state.nonce}/", {"nonce": "wrong", "user": "u", "password": "p"})[0], 400)
        self.assertEqual(self.request(server, f"/{state.nonce}/", {"nonce": state.nonce, "user": "", "password": ""})[0], 400)
        wiki.login.assert_not_called()

    def test_login_failure_is_shown_and_not_saved(self):
        def fail(name, password):
            raise wiki.CliError("bad password")

        state, server = self.start(fail)
        status, page = self.request(server, f"/{state.nonce}/", {"nonce": state.nonce, "user": "u", "password": "p"})
        self.assertEqual(status, 400)
        self.assertIn("bad password", page)
        self.assertFalse(state.done.is_set())

    def test_login_saves_encrypted_session_and_checks_rights(self):
        client = Mock()
        client.whoami.return_value = {"name": "User", "rights": ["edit"]}
        with patch.object(wiki, "Api", return_value=client), patch.object(wiki, "save_session") as save:
            self.assertEqual(wiki.login("User@AzSkills", "secret"), "User")
        client.login.assert_called_once_with("User@AzSkills", "secret")
        save.assert_called_once_with(client.cookies)
        client.whoami.return_value = {"name": "User", "rights": []}
        with patch.object(wiki, "Api", return_value=client), patch.object(wiki, "save_session") as save, self.assertRaises(wiki.CliError):
            wiki.login("User@AzSkills", "secret")
        save.assert_not_called()

    def test_cli_login_opens_the_same_browser_page(self):
        with patch.object(wiki, "open_login", return_value=("User", "http://127.0.0.1/")) as opener, \
                contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(wiki.main(["--command", "login"]), 0)
        opener.assert_called_once_with()
        self.assertIn("saved encrypted session for User", output.getvalue())

    def test_mcp_handshake_lists_and_opens_login(self):
        requests = [
            {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
            {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "wiki_login", "arguments": {}}},
        ]
        stdin = io.StringIO("".join(json.dumps(item) + "\n" for item in requests))
        stdout = io.StringIO()
        stdin.reconfigure = Mock()
        stdout.reconfigure = Mock()
        with patch.object(mcp.sys, "stdin", stdin), patch.object(mcp.sys, "stdout", stdout), \
                patch.object(mcp, "open_login", return_value=("User", "http://127.0.0.1/")):
            mcp.main()
        replies = [json.loads(line) for line in stdout.getvalue().splitlines()]
        self.assertEqual(replies[0]["result"]["serverInfo"]["name"], "brotato-wiki")
        self.assertEqual(replies[0]["result"]["serverInfo"]["version"], "2.3.0")
        self.assertEqual(replies[1]["result"]["tools"][0]["name"], "wiki_login")
        self.assertFalse(replies[2]["result"]["isError"])
        self.assertIn("User", replies[2]["result"]["content"][0]["text"])



if __name__ == "__main__":
    unittest.main()
