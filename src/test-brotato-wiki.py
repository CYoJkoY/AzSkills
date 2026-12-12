"""Offline behavior tests for the standard-library Brotato Wiki transport."""

import ast
import contextlib
import http.server
import importlib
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

SCRIPTS = Path(__file__).resolve().parents[1] / "plugins/brotato-wiki/scripts"
sys.path.insert(0, str(SCRIPTS))

from wiki_lib import (  # noqa: E402
    api_client, cli, entry_editor, login_page, page_editor, session_store, settings, uploads,
    workflows,
)
from wiki_lib.errors import ApiError, CliError  # noqa: E402

mcp = importlib.import_module("mcp_server")

PACKAGE_FILES = sorted((SCRIPTS / "wiki_lib").glob("*.py")) + [SCRIPTS / "wiki.py", SCRIPTS / "mcp_server.py"]


class IsolatedSettingsTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        patcher = patch.object(settings, "SETTINGS_FILE", Path(directory.name) / "settings.json")
        patcher.start()
        self.addCleanup(patcher.stop)
        sessions = patch.object(session_store, "SESSION_FILE", Path(directory.name) / "session.bin")
        sessions.start()
        self.addCleanup(sessions.stop)


class SettingsTests(IsolatedSettingsTest):
    def test_read_is_offline_and_creates_no_file(self):
        result = settings.settings_result()
        self.assertEqual(result["values"], settings.DEFAULTS)
        self.assertFalse(settings.SETTINGS_FILE.exists())
        self.assertEqual(set(result["schema"]["properties"]), set(result["values"]))
        tools = {item["tool"] for group in result["layout"] for item in group["items"] if item["kind"] == "tool"}
        self.assertTrue(tools <= {tool["name"] for tool in mcp.TOOLS})

    def test_partial_update_persists_and_changes_api_cli_mcp_defaults(self):
        settings.update_settings({"search_limit": 23, "request_timeout": 15})
        values = settings.update_settings({"read_attempts": 2})
        self.assertEqual(values["search_limit"], 23)
        self.assertEqual(settings.read_settings(), values)
        with patch.object(api_client, "load_session", return_value=False):
            api = api_client.Api()
            self.assertEqual((api.timeout, api.retries), (15, 2))
            override = api_client.Api(timeout=8, retries=1)
            self.assertEqual((override.timeout, override.retries), (8, 1))
        self.assertEqual(cli.parse_args(["--command", "search"]).limit, 23)
        self.assertEqual(cli.parse_args(["--command", "search", "--limit", "4"]).limit, 4)
        with patch.object(mcp, "run_cli", return_value=(0, "ok")) as run:
            mcp.call_tool("wiki_search", {"query": "Weapons"})
            self.assertEqual(run.call_args.kwargs["limit"], 23)
            mcp.call_tool("wiki_search", {"query": "Weapons", "limit": 7})
            self.assertEqual(run.call_args.kwargs["limit"], 7)

    def test_invalid_updates_are_atomic(self):
        settings.update_settings({"search_limit": 12})
        before = settings.SETTINGS_FILE.read_bytes()
        for changes in ({}, [], {"password": "secret"}, {"search_limit": True}, {"request_timeout": 4},
                        {"read_attempts": 6}, {"login_timeout": 1801}, {"search_limit": 2, "read_attempts": 0}):
            with self.subTest(changes=changes), self.assertRaises(CliError):
                settings.update_settings(changes)
            self.assertEqual(settings.SETTINGS_FILE.read_bytes(), before)
        self.assertEqual(list(settings.SETTINGS_FILE.parent.glob("*.tmp")), [])

    def test_corrupt_config_reports_path_without_overwriting(self):
        settings.SETTINGS_FILE.write_text("{broken", encoding="utf-8")
        with self.assertRaises(CliError) as caught:
            settings.read_settings()
        self.assertIn(str(settings.SETTINGS_FILE), str(caught.exception))
        with self.assertRaises(CliError):
            settings.update_settings({"search_limit": 3})
        self.assertEqual(settings.SETTINGS_FILE.read_text(), "{broken")

    def test_failed_replace_preserves_previous_file_and_cleans_temporary(self):
        settings.update_settings({"search_limit": 14})
        with patch.object(Path, "replace", side_effect=OSError("file locked")), self.assertRaises(OSError):
            settings.update_settings({"search_limit": 22})
        self.assertEqual(settings.read_settings()["search_limit"], 14)
        self.assertEqual(list(settings.SETTINGS_FILE.parent.glob("*.tmp")), [])

    def test_mcp_settings_handshake_read_update_and_error(self):
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            mcp.handle({"id": 1, "method": "initialize", "params": {"protocolVersion": "2025-11-25"}})
            for request_id, name, arguments in [
                (2, "wiki_settings_read", {}),
                (3, "wiki_settings_update", {"set": {"search_limit": 20}}),
                (4, "wiki_settings_update", {"set": {"search_limit": 0}}),
            ]:
                mcp.handle({"id": request_id, "method": "tools/call", "params": {"name": name, "arguments": arguments}})
        replies = [json.loads(line)["result"] for line in output.getvalue().splitlines()]
        self.assertEqual(replies[0]["protocolVersion"], "2025-11-25")
        self.assertEqual(replies[0]["capabilities"]["experimental"]["openai/settings"], mcp.SETTINGS_CAPABILITY)
        self.assertEqual(replies[1]["structuredContent"]["values"]["search_limit"], 10)
        self.assertEqual(replies[2]["structuredContent"]["values"]["search_limit"], 20)
        self.assertTrue(replies[3]["isError"])

    def test_discovery_falls_back_to_initialize_and_keeps_settings_available(self):
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            mcp.handle({"id": 1, "method": "server/discover"})
            mcp.handle({"id": 2, "method": "initialize", "params": {"protocolVersion": "2026-07-28"}})
            mcp.handle({"id": 3, "method": "tools/list"})
            mcp.handle({"id": 4, "method": "tools/call", "params": {"name": "wiki_settings_read", "arguments": {}}})
        replies = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual(replies[0]["error"]["code"], -32601)
        initialized = replies[1]["result"]
        self.assertEqual(initialized["protocolVersion"], "2025-11-25")
        for location in ("extensions", "experimental"):
            self.assertEqual(initialized["capabilities"][location]["openai/settings"], mcp.SETTINGS_CAPABILITY)
        names = {tool["name"] for tool in replies[2]["result"]["tools"]}
        self.assertTrue(set(mcp.SETTINGS_CAPABILITY.values()) <= names)
        self.assertFalse(replies[3]["result"]["isError"])
        self.assertEqual(replies[3]["result"]["structuredContent"]["values"], settings.DEFAULTS)


def page(text="old", revid=42):
    return {"title": "Weapons", "revisions": [{
        "revid": revid, "timestamp": "2026-12-12T00:00:00Z",
        "slots": {"main": {"content": text}},
    }]}


DATA_TEXT = (
    "{{#switch:{{{1|}}}\n"
    "|flaming bat = {{#switch:{{lc:{{{2|}}}}}\n"
    "\t|rarity=1\n"
    "\t|damage={{#switch:{{lc:{{{3|}}}}}\n"
    "\t\t|1=12\n"
    "\t\t|#default=-\n"
    "\t}}\n"
    "}}\n"
    "\n"
    "|spiky shield = {{#switch:{{lc:{{{2|}}}}}\n"
    "\t|rarity=2\n"
    "\t|#default=-\n"
    "}}\n"
    "\n"
    "}}\n"
)


def data_page(text=DATA_TEXT, revid=42):
    return {"title": "Template:Weapon Data", "revisions": [{
        "revid": revid, "timestamp": "2026-12-12T00:00:00Z",
        "slots": {"main": {"content": text}},
    }]}


class TransportTests(IsolatedSettingsTest):
    def setUp(self):
        super().setUp()
        self.env = patch.dict(os.environ, {
            cli.USER_ENV: "User@AzSkills", cli.PASSWORD_ENV: "test-secret",
        }, clear=True)
        self.env.start()
        self.addCleanup(self.env.stop)
        self.client = Mock()
        self.client.siteinfo.return_value = {"sitename": "Brotato Wiki", "generator": "MediaWiki 1.43"}
        self.client.whoami.return_value = {"name": "User", "rights": ["edit", "createpage"]}
        self.factory = patch.object(cli, "Api", return_value=self.client)
        self.factory.start()
        self.addCleanup(self.factory.stop)

    def run_command(self, command, *options):
        output, errors = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(errors):
            result = cli.main(["--command", command, *options])
        return result, output.getvalue(), errors.getvalue()

    def publish(self, *options):
        with patch.object(cli, "read_draft", return_value="new土豆"):
            return self.run_command("publish", "--title", "Weapons", "--path", "draft", "--summary", "Fix value", *options)

    def test_check_ready_never_edits(self):
        result, output, _ = self.run_command("check")
        self.assertEqual(result, 0)
        self.assertIn("successful as User", output)
        self.assertIn("create-page right: yes", output)
        self.client.request.assert_not_called()

    def test_check_incomplete_credentials(self):
        del os.environ[cli.PASSWORD_ENV]
        self.assertEqual(self.run_command("check")[0], 2)
        self.client.login.assert_not_called()

    def test_check_reuses_saved_session(self):
        self.client.has_saved_session = True
        result, output, _ = self.run_command("check")
        self.assertEqual(result, 0)
        self.assertIn("successful as User (saved session)", output)
        self.client.login.assert_not_called()

    def test_check_failed_login(self):
        self.client.login.side_effect = CliError("incorrect credentials")
        self.assertEqual(self.run_command("check")[0], 1)

    def test_check_anonymous_lacks_right_or_blocked(self):
        for identity in ({"anon": True}, {"name": "User", "rights": []},
                         {"name": "User", "rights": ["edit"], "blockid": 1}):
            with self.subTest(identity=identity):
                self.client.whoami.return_value = identity
                self.assertEqual(self.run_command("check")[0], 1)

    def test_check_network_failure(self):
        self.client.siteinfo.side_effect = CliError("offline")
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
        self.client.request.side_effect = ApiError("editconflict", "Changed")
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
        with patch.object(cli, "require_path", return_value=target):
            self.assertEqual(self.run_command("download", "--title", "Weapons")[0], 0)
        target.write_text.assert_called_once_with("old", encoding="utf-8", newline="\n")
        with patch.object(cli, "read_draft", return_value="new"):
            self.assertIn("+new", self.run_command("diff", "--title", "Weapons", "--path", "draft")[1])
            self.client.request.return_value = {"parse": {"text": "<p>new</p>"}}
            self.assertIn("<p>new</p>", self.run_command("preview", "--title", "Weapons", "--path", "draft")[1])
            self.assertEqual(self.client.request.call_args.args[0]["action"], "parse")

    def test_config_is_deprecated_and_opens_login(self):
        with patch.object(cli, "open_login", return_value=("User", "http://127.0.0.1/")):
            result, output, errors = self.run_command("config")
        self.assertEqual(result, 0)
        self.assertIn("config is deprecated", errors)
        self.assertIn("saved encrypted session for User", output)

    def test_get_entry_reports_revision_and_exact_entry(self):
        self.client.page.return_value = data_page()
        result, output, _ = self.run_command("get-entry", "--title", "Template:Weapon Data", "--key", "spiky shield")
        self.assertEqual(result, 0)
        self.assertIn("revid=42 entry=spiky shield", output)
        self.assertIn("|spiky shield =", output)
        self.assertNotIn("flaming bat", output)

    def test_preview_entry_requires_current_base_and_only_parses(self):
        self.client.page.return_value = data_page()
        self.client.request.return_value = {"parse": {"text": "<p>preview</p>"}}
        replacement = "|flaming bat = {{#switch:{{lc:{{{2|}}}}}\n\t|rarity=1\n}}\n"
        result, output, _ = self.run_command(
            "preview-entry", "--title", "Template:Weapon Data", "--key", "flaming bat",
            "--text", replacement, "--base", "42",
        )
        self.assertEqual(result, 0)
        self.assertIn("+", output)
        self.assertIn("<p>preview</p>", output)
        self.assertEqual(self.client.request.call_args.args[0]["action"], "parse")
        self.assertEqual(
            self.run_command(
                "preview-entry", "--title", "Template:Weapon Data", "--key", "flaming bat",
                "--text", replacement, "--base", "41",
            )[0],
            2,
        )

    def test_edit_entry_saves_one_entry_and_keeps_the_rest(self):
        replacement = "|flaming bat = {{#switch:{{lc:{{{2|}}}}}\n\t|rarity=3\n}}\n"
        saved_text = entry_editor.replace_entry("Template:Weapon Data", "flaming bat", DATA_TEXT, replacement)
        self.client.page.side_effect = [data_page(), data_page(), data_page(saved_text, 43)]
        self.client.csrf.return_value = "csrf"
        self.client.request.return_value = {"edit": {"result": "Success", "title": "Template:Weapon Data", "newrevid": 43}}
        result, output, _ = self.run_command(
            "edit-entry", "--title", "Template:Weapon Data", "--key", "flaming bat",
            "--text", replacement, "--base", "42", "--summary", "Update Flaming Bat rarity",
        )
        self.assertEqual(result, 0)
        self.assertIn("revid=43", output)
        params = self.client.request.call_args.args[0]
        self.assertEqual(params["baserevid"], 42)
        self.assertEqual(params["summary"], "Update Flaming Bat rarity")
        self.assertIn("|rarity=3", params["text"])
        self.assertIn("|spiky shield =", params["text"])
        self.assertEqual(params["text"].count("|flaming bat ="), 1)

    def test_edit_entry_refuses_stale_base_before_any_write(self):
        self.client.page.return_value = data_page()
        result, _, errors = self.run_command(
            "edit-entry", "--title", "Template:Weapon Data", "--key", "flaming bat",
            "--text", "|flaming bat = x\n", "--base", "41", "--summary", "s",
        )
        self.assertEqual(result, 2)
        self.assertIn("Revision moved", errors)
        self.client.request.assert_not_called()

    def test_edit_entry_requires_key_base_and_summary(self):
        for options in (
            ["--title", "Template:Weapon Data", "--text", "|flaming bat = x\n", "--base", "42", "--summary", "s"],
            ["--title", "Template:Weapon Data", "--key", "flaming bat", "--text", "|flaming bat = x\n", "--summary", "s"],
            ["--title", "Template:Weapon Data", "--key", "flaming bat", "--text", "|flaming bat = x\n", "--base", "42"],
        ):
            with self.subTest(options=options):
                self.assertEqual(self.run_command("edit-entry", *options)[0], 2)
        self.client.page.assert_not_called()


class EntryEditorTests(unittest.TestCase):
    def test_entry_boundaries_skip_indented_inner_lines(self):
        entries = entry_editor.entry_lines(DATA_TEXT)
        self.assertEqual([key for _, _, key in entries], ["flaming bat", "spiky shield"])
        self.assertEqual(entry_editor.get_entry("Template:Weapon Data", "flaming bat", DATA_TEXT),
                         DATA_TEXT[entries[0][0]:entries[1][0]])

    def test_replace_preserves_other_entries_and_surrounding_text(self):
        replacement = "|flaming bat = {{#switch:{{lc:{{{2|}}}}}\n\t|rarity=4\n}}\n"
        updated = entry_editor.replace_entry("Template:Weapon Data", "flaming bat", DATA_TEXT, replacement)
        self.assertIn(replacement, updated)
        self.assertEqual(entry_editor.get_entry("Template:Weapon Data", "spiky shield", updated),
                         entry_editor.get_entry("Template:Weapon Data", "spiky shield", DATA_TEXT))
        self.assertTrue(updated.startswith("{{#switch:{{{1|}}}\n"))
        self.assertTrue(updated.endswith("}}\n"))

    def test_missing_duplicate_and_ambiguous_keys_are_rejected(self):
        duplicated = DATA_TEXT + "|flaming bat = duplicate\n"
        for text, key in ((DATA_TEXT, "missing"), (duplicated, "flaming bat")):
            with self.subTest(key=key), self.assertRaises(CliError):
                entry_editor.get_entry("Template:Weapon Data", key, text)
        with self.assertRaises(CliError):
            entry_editor.replace_entry("Template:Weapon Data", "flaming bat", DATA_TEXT,
                                       "|spiky shield = wrong key\n")
        with self.assertRaises(CliError):
            entry_editor.replace_entry("Template:Weapon Data", "flaming bat", DATA_TEXT,
                                       "|flaming bat = one\n|flaming bat = two\n")

    def test_only_data_templates_and_plain_keys_are_allowed(self):
        for title in ("Weapons", "Template:Weapon Data/doc"):
            with self.subTest(title=title), self.assertRaises(CliError):
                entry_editor.get_entry(title, "flaming bat", DATA_TEXT)
        for key in ("", " padded", "a|b", "a=b", "a\nb"):
            with self.subTest(key=key), self.assertRaises(CliError):
                entry_editor.get_entry("Template:Weapon Data", key, DATA_TEXT)
        for title in (
            "Template:Weapon Data", "template:item_data", "Template:Character Data",
            "Template:Enemy Data", "Template:Boss Data", "Template:Elite Data",
        ):
            with self.subTest(title=title), self.assertRaises(CliError):
                entry_editor.get_entry(title, "missing", DATA_TEXT)

    def test_entry_end_stops_at_the_default_branch(self):
        text = "{{#switch:{{{1|}}}\n|only = value\n|#default=-\n}}\n"
        self.assertEqual(entry_editor.get_entry("Template:Item Data", "only", text), "|only = value\n")
        replacement = "|only = changed\n"
        self.assertEqual(entry_editor.replace_entry("Template:Item Data", "only", text, replacement),
                         "{{#switch:{{{1|}}}\n|only = changed\n|#default=-\n}}\n")

    def test_add_entry_inserts_before_default_and_rejects_duplicates(self):
        text = "{{#switch:{{{1|}}}\n|a = 1\n|#default=-\n}}\n"
        updated = entry_editor.add_entry("Template:Item Data", "b", text, "|b = 2\n")
        self.assertEqual(updated, "{{#switch:{{{1|}}}\n|a = 1\n|b = 2\n|#default=-\n}}\n")
        for key, entry in (("a", "|a = 9\n"), ("c", "|wrong = 9\n"), ("c", "|c = 1\n|c = 2\n")):
            with self.subTest(key=key), self.assertRaises(CliError):
                entry_editor.add_entry("Template:Item Data", key, text, entry)
        with self.assertRaises(CliError):
            entry_editor.add_entry("Template:Item Data", "b", "{{#switch:{{{1|}}}\n|a = 1\n}}\n", "|b = 2\n")


ARTICLE_TEXT = (
    "{{Infobox Item|name={{PAGENAME}}}}\n"
    "== Stats ==\nold stats\n\n"
    "=== Notes ===\nnested note\n\n"
    "== Update History ==\nold history\n"
)

INDEX_TEXT = (
    "==Items List==\n"
    "\t{{TableRowItem|Acid}}\n"
    "\t{{TableRowItem|Adder}}\n"
    "  {{TableRowItem|Bandana}}\n"
)


class PageEditorTests(unittest.TestCase):
    def test_replace_section_keeps_heading_and_sibling_sections(self):
        updated = page_editor.replace_section(ARTICLE_TEXT, "Stats", "new stats\n")
        self.assertIn("== Stats ==\nnew stats\n", updated)
        self.assertIn("== Update History ==\nold history\n", updated)
        self.assertNotIn("old stats", updated)
        self.assertNotIn("nested note", updated)

    def test_replace_section_of_a_subsection_keeps_its_parent(self):
        updated = page_editor.replace_section(ARTICLE_TEXT, "Notes", "new note\n")
        self.assertIn("== Stats ==\nold stats\n\n=== Notes ===\nnew note\n", updated)
        self.assertIn("== Update History ==\nold history\n", updated)

    def test_replace_section_requires_one_exact_heading(self):
        for section in ("", "Stats\nmore", "Missing"):
            with self.subTest(section=section), self.assertRaises(CliError):
                page_editor.replace_section(ARTICLE_TEXT, section, "x\n")
        duplicated = ARTICLE_TEXT + "== Stats ==\nsecond\n"
        with self.assertRaises(CliError):
            page_editor.replace_section(duplicated, "Stats", "x\n")

    def test_insert_index_row_before_anchor_and_rejects_bad_input(self):
        updated = page_editor.insert_index_row("Items", "item", "Axe", "Acid", INDEX_TEXT)
        self.assertEqual(updated, INDEX_TEXT.replace(
            "\t{{TableRowItem|Acid}}\n", "\t{{TableRowItem|Axe}}\n\t{{TableRowItem|Acid}}\n"))
        with self.assertRaises(CliError):
            page_editor.insert_index_row("Items", "item", "Acid", "Adder", INDEX_TEXT)
        for title, kind, name, anchor in (
            ("Weapons", "item", "X", "Acid"),
            ("Items", "boss", "X", "Acid"),
            ("Items", "item", "X", "Missing"),
            ("Items", "item", "bad|name", "Acid"),
        ):
            with self.subTest(title=title, kind=kind, name=name, anchor=anchor), self.assertRaises(CliError):
                page_editor.insert_index_row(title, kind, name, anchor, INDEX_TEXT)


class WorkflowTests(unittest.TestCase):
    def test_article_starter_matches_page_families(self):
        for kind in ("item", "weapon", "character", "enemy", "elite", "boss"):
            with self.subTest(kind=kind):
                text = workflows.article_starter(kind, "Test Thing")
                self.assertIn("Brotato Wiki", text)
                self.assertIn("Test Thing", text)
                self.assertNotIn("{{{", text)
        self.assertTrue(workflows.article_starter("weapon", "Bat").startswith("<metadesc>"))
        self.assertIn("{{Weapon|type=melee}}", workflows.article_starter("weapon", "Bat"))
        with self.assertRaises(CliError):
            workflows.article_starter("npc", "Nobody")

    def test_new_entry_plan_is_three_separate_steps(self):
        plan = workflows.new_entry_plan("item", "Rusty Antenna", anchor="Acid")
        self.assertEqual([step["operation"] for step in plan["steps"]],
                         ["create-page", "add-data-entry", "insert-index-row"])
        self.assertEqual(plan["steps"][1]["title"], "Template:Item Data")
        self.assertEqual(plan["steps"][2]["title"], "Items")
        self.assertEqual(plan["steps"][2]["anchor"], "Acid")
        with self.assertRaises(CliError):
            workflows.new_entry_plan("boss", "Big Boss")


class ApiTests(IsolatedSettingsTest):
    def test_only_standard_library_imports(self):
        local = {path.stem for path in (SCRIPTS / "wiki_lib").glob("*.py")} | {"wiki_lib"}
        for path in PACKAGE_FILES:
            for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
                modules = []
                if isinstance(node, ast.Import):
                    modules = [alias.name for alias in node.names]
                elif isinstance(node, ast.ImportFrom):
                    modules = [node.module or ""]
                for name in modules:
                    top = name.split(".")[0]
                    if top in local or top == "":
                        continue
                    self.assertIn(top, sys.stdlib_module_names, f"{path.name} imports {top}")

    def test_api_error_and_invalid_json(self):
        for raw, error_type in ((b'{"error":{"code":"badtoken","info":"Expired"}}', ApiError),
                                (b'<html>Unavailable</html>', CliError)):
            with self.subTest(raw=raw):
                api = api_client.Api()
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
                api = api_client.Api()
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
        for action, attempts in (("query", 3), ("edit", 1), ("login", 1), ("upload", 1)):
            with self.subTest(action=action):
                api = api_client.Api()
                api._send = Mock(side_effect=urllib.error.URLError("TLS EOF"))
                with patch.object(api_client.time, "sleep"), self.assertRaises(CliError):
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
            api = api_client.Api(f"http://127.0.0.1:{server.server_port}/api.php")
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
        cookie = http.cookiejar.Cookie(
            version=0, name="session", value="secret-cookie", port=None,
            port_specified=False, domain=".example.test", domain_specified=True,
            domain_initial_dot=True, path="/", path_specified=True, secure=True,
            expires=None, discard=True, comment=None, comment_url=None,
            rest={"HttpOnly": None}, rfc2109=False,
        )
        source = http.cookiejar.CookieJar()
        source.set_cookie(cookie)
        destination = http.cookiejar.CookieJar()
        with tempfile.TemporaryDirectory() as directory, \
                patch.object(session_store, "SESSION_FILE", Path(directory) / "session.bin"), \
                patch.object(session_store, "protect_session", side_effect=lambda value: value[::-1]), \
                patch.object(session_store, "unprotect_session", side_effect=lambda value: value[::-1]):
            session_store.save_session(source)
            self.assertNotIn(b"secret-cookie", session_store.SESSION_FILE.read_bytes())
            self.assertTrue(session_store.load_session(destination))
            self.assertEqual(next(iter(destination)).value, "secret-cookie")
            self.assertTrue(session_store.delete_session())
            self.assertFalse(session_store.load_session(http.cookiejar.CookieJar()))

    def test_multipart_body_encodes_fields_and_file_parts(self):
        api = api_client.Api()
        captured = {}

        class Response:
            def __enter__(self):
                return self

            def __exit__(self, *exc):
                return False

            def read(self):
                return b'{"upload":{"result":"Success"}}'

        def open_(request, timeout=None):
            captured["request"] = request
            return Response()

        api.opener.open = open_
        result = api.request_multipart(
            {"action": "upload", "filename": "A.png", "comment": "土豆"},
            {"file": ("A.png", b"PNGDATA", "image/png")},
        )
        self.assertEqual(result["upload"]["result"], "Success")
        request = captured["request"]
        self.assertTrue(request.headers["Content-type"].startswith("multipart/form-data; boundary="))
        body = request.data
        self.assertIn(b'name="action"\r\n\r\nupload\r\n', body)
        self.assertIn("土豆".encode(), body)
        self.assertIn(b'name="file"; filename="A.png"', body)
        self.assertIn(b"Content-Type: image/png", body)
        self.assertIn(b"PNGDATA", body)
        self.assertTrue(body.endswith(b"--\r\n"))

    def test_multipart_errors_surface_without_retry(self):
        api = api_client.Api()

        class Response:
            def __enter__(self):
                return self

            def __exit__(self, *exc):
                return False

            def read(self):
                return b'{"error":{"code":"badtoken","info":"Expired"}}'

        api.opener.open = Mock(return_value=Response())
        with self.assertRaises(ApiError):
            api.request_multipart({"action": "upload"}, {"file": ("A.png", b"x", "image/png")})
        self.assertEqual(api.opener.open.call_count, 1)


class UploadTests(IsolatedSettingsTest):
    def setUp(self):
        super().setUp()
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.directory = Path(directory.name)
        self.api = Mock()
        self.api.csrf.return_value = "csrf"
        self.api.siteinfo.return_value = {"maxuploadsize": 100 * 1024 * 1024}
        self.existing: dict[str, dict] = {}

    def write(self, name="icon.png", content=b"png-bytes"):
        path = self.directory / name
        path.write_bytes(content)
        return path

    def info(self, sha1, size=9):
        return {"info": {"sha1": sha1, "size": size, "url": "https://example.test/x.png"}}

    def install_conflicts(self, names):
        taken = set(names)

        def file_info(api, name):
            if name in self.existing:
                return self.existing[name]
            if name in taken:
                return self.info("other")
            return None
        patcher = patch.object(uploads, "file_info", side_effect=file_info)
        patcher.start()
        self.addCleanup(patcher.stop)

    def install_verify(self, sha1=None, size=9):
        patcher = patch.object(
            uploads, "verify_upload",
            return_value={"sha1": sha1 or __import__("hashlib").sha1(b"png-bytes").hexdigest(),
                          "size": size, "url": "u"},
        )
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_validate_name_rejects_illegal_and_normalizes(self):
        self.assertEqual(uploads.validate_name("Rusty_Antenna.png"), "Rusty Antenna.png")
        for bad in ("", "A|B.png", "A#B.png", "[A].png", ".hidden.png", "A\nB.png", "x" * 241):
            with self.subTest(bad=bad), self.assertRaises(CliError):
                uploads.validate_name(bad)

    def test_rename_candidates_increment(self):
        candidates = uploads.renamed_candidates("A.png")
        self.assertEqual([next(candidates) for _ in range(3)],
                         ["A (AzSkills).png", "A (AzSkills 2).png", "A (AzSkills 3).png"])

    def test_resolve_name_policies(self):
        self.existing = {"A.png": self.info("old")}
        self.install_conflicts({"A.png", "A (AzSkills).png"})
        self.assertEqual(uploads.resolve_name(self.api, "A.png", "skip")[0], "A.png")
        self.assertEqual(uploads.resolve_name(self.api, "A.png", "overwrite")[0], "A.png")
        self.assertEqual(uploads.resolve_name(self.api, "A.png", "rename")[0], "A (AzSkills 2).png")
        with self.assertRaises(CliError):
            uploads.resolve_name(self.api, "A.png", "fail")
        with self.assertRaises(CliError):
            uploads.resolve_name(self.api, "A.png", "unknown")
        self.assertEqual(uploads.resolve_name(self.api, "B.png", "fail"), ("B.png", None))

    def test_upload_skip_does_not_write(self):
        self.existing = {"icon.png": self.info("old")}
        self.install_conflicts({"icon.png"})
        report = uploads.upload_file(self.api, self.write(), None, conflict="skip")
        self.assertEqual(report["status"], "skipped")
        self.api.request_multipart.assert_not_called()

    def test_overwrite_requires_summary_and_explicit_ignore(self):
        self.existing = {"icon.png": self.info("old")}
        self.install_conflicts({"icon.png"})
        path = self.write()
        with self.assertRaises(CliError):
            uploads.upload_file(self.api, path, None, conflict="overwrite")
        with self.assertRaises(CliError):
            uploads.upload_file(self.api, path, None, conflict="overwrite", summary="replace")
        self.api.request_multipart.assert_not_called()

    def test_single_upload_verifies_and_reports(self):
        self.install_conflicts(set())
        self.install_verify()
        self.api.request_multipart.return_value = {"upload": {"result": "Success"}}
        report = uploads.upload_file(self.api, self.write(), "New Name.png")
        self.assertEqual(report["status"], "uploaded")
        self.assertFalse(report["replaced"])
        params = self.api.request_multipart.call_args.args[0]
        self.assertEqual(params["filename"], "New Name.png")
        self.assertEqual(params["ignorewarnings"], "0")
        self.assertEqual(self.api.request_multipart.call_args.args[1]["file"][2], "image/png")

    def test_duplicate_warning_policies(self):
        self.install_conflicts(set())
        self.install_verify()
        warning = {"upload": {"result": "Warning", "warnings": {"exists": {"message": "A file with this name exists"}},
                              "filekey": "key"}}
        self.api.request_multipart.side_effect = [warning, {"upload": {"result": "Success"}}]
        report = uploads.upload_file(self.api, self.write(), "A.png", conflict="rename")
        self.assertTrue(report["renamed"])
        self.assertEqual(report["name"], "A (AzSkills).png")
        self.api.request_multipart.side_effect = [warning]
        with self.assertRaises(CliError) as caught:
            uploads.upload_file(self.api, self.write(), "A.png", conflict="fail")
        self.assertIn("--conflict rename", str(caught.exception))
        self.api.request_multipart.side_effect = [warning]
        report = uploads.upload_file(self.api, self.write(), "A.png", conflict="skip")
        self.assertEqual(report["status"], "skipped")

    def test_duplicate_warning_can_be_ignored_explicitly(self):
        self.install_conflicts(set())
        self.install_verify()
        warning = {"upload": {"result": "Warning", "warnings": {"exists": {"message": "exists"}},
                              "filekey": "key"}}
        self.api.request_multipart.return_value = warning
        self.api.request.return_value = {"upload": {"result": "Success"}}
        report = uploads.upload_file(self.api, self.write(), "A.png", summary="replace",
                                     ignore_warnings=True)
        self.assertEqual(report["status"], "uploaded")
        self.assertEqual(self.api.request.call_args.args[0]["filekey"], "key")
        self.assertEqual(self.api.request.call_args.args[0]["ignorewarnings"], "1")

    def test_chunked_upload_stashes_then_finishes(self):
        self.install_conflicts(set())
        self.install_verify(size=20)
        self.api.request_multipart.side_effect = [
            {"upload": {"result": "Continue", "offset": 8, "filekey": "k1"}},
            {"upload": {"result": "Continue", "offset": 16, "filekey": "k1"}},
            {"upload": {"result": "Continue", "offset": 20, "filekey": "k1"}},
        ]
        self.api.request.return_value = {"upload": {"result": "Success"}}
        report = uploads.upload_file(self.api, self.write(content=b"x" * 20), None, chunk_size=8)
        self.assertEqual(report["status"], "uploaded")
        offsets = [call.args[0]["offset"] for call in self.api.request_multipart.call_args_list]
        self.assertEqual(offsets, [0, 8, 16])
        self.assertEqual(self.api.request.call_args.args[0]["filekey"], "k1")

    def test_chunk_stop_and_readback_mismatch_raise(self):
        self.install_conflicts(set())
        self.api.request_multipart.return_value = {"upload": {"result": "Failure", "info": "bad"}}
        with self.assertRaises(CliError):
            uploads.upload_file(self.api, self.write(content=b"x" * 20), None, chunk_size=8)
        self.api.request_multipart.return_value = {"upload": {"result": "Success"}}
        with patch.object(uploads, "resolve_name", return_value=("icon.png", None)), \
                patch.object(uploads, "file_info", return_value=self.info("different", 5)):
            with self.assertRaises(CliError) as caught:
                uploads.upload_file(self.api, self.write(), None)
        self.assertIn("differs on re-read", str(caught.exception))

    def test_size_limit_rejects_before_write(self):
        path = self.write(content=b"x" * 50)
        with self.assertRaises(CliError):
            uploads.upload_file(self.api, path, None, max_upload=10)
        self.api.request_multipart.assert_not_called()

    def test_upload_many_reports_partial_failures(self):
        good = self.write("good.png")
        bad = self.directory / "missing.png"
        with patch.object(uploads, "upload_file", side_effect=[
            {"name": "good.png", "status": "uploaded"},
            CliError("File not found"),
        ]):
            report = uploads.upload_many(self.api, [good, bad], conflict="fail", summary=None)
        self.assertEqual([item["status"] for item in report], ["uploaded", "error"])
        with self.assertRaises(CliError):
            uploads.upload_many(self.api, [good], conflict="fail", summary=None,
                                names=["a", "b"])

    def test_description_update_verifies_re_read(self):
        self.api.request.return_value = {"edit": {"result": "Success"}}
        self.api.page.return_value = page("new text")
        uploads.update_description(self.api, "A.png", "new text", "s")
        self.assertEqual(self.api.request.call_args.args[0]["title"], "File:A.png")
        self.api.page.return_value = page("other")
        with self.assertRaises(CliError):
            uploads.update_description(self.api, "A.png", "new text", "s")


class UploadCliAndMcpTests(IsolatedSettingsTest):
    def setUp(self):
        super().setUp()
        self.env = patch.dict(os.environ, {
            cli.USER_ENV: "User@AzSkills", cli.PASSWORD_ENV: "test-secret",
        }, clear=True)
        self.env.start()
        self.addCleanup(self.env.stop)
        self.client = Mock()
        self.factory = patch.object(cli, "Api", return_value=self.client)
        self.factory.start()
        self.addCleanup(self.factory.stop)

    def run_command(self, command, *options):
        output, errors = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(errors):
            result = cli.main(["--command", command, *options])
        return result, output.getvalue(), errors.getvalue()

    def test_upload_cli_separates_image_and_description_sources(self):
        self.client.request_multipart.return_value = {"upload": {"result": "Success"}}
        image = Path("image.png")
        description = Path("description.wikitext")
        with patch.object(cli, "require_files", return_value=[image]), \
                patch.object(cli, "upload_file", return_value={"name": "image.png", "status": "uploaded",
                                                              "verified": {"sha1": "s", "size": 1}}) as upload, \
                patch.object(cli, "read_draft", return_value="desc") as read:
            result, _, _ = self.run_command(
                "upload", "--path", "image.png", "--conflict", "rename",
                "--description-path", "description.wikitext", "--chunk-size", "16",
            )
        self.assertEqual(result, 0)
        self.assertEqual(upload.call_args.kwargs["text"], "desc")
        self.assertEqual(upload.call_args.kwargs["chunk_size"], 16)
        read.assert_called_once_with(description)

    def test_upload_cli_rejects_bad_chunk_and_multi_names(self):
        with self.assertRaises(SystemExit):
            self.run_command("upload", "--chunk-size", "0")
        with patch.object(cli, "require_files", return_value=[Path("a.png")]):
            self.assertEqual(self.run_command("upload", "--path", "a.png", "--name", "a", "b")[0], 2)

    def test_upload_many_cli_exit_code_reflects_errors(self):
        with patch.object(cli, "require_files", return_value=[Path("a.png"), Path("b.png")]), \
                patch.object(cli, "upload_many", return_value=[
                    {"name": "a.png", "status": "uploaded", "verified": {}},
                    {"name": "b.png", "status": "error", "error": "boom"},
                ]):
            result, output, errors = self.run_command("upload-many", "--files", "a.png", "b.png")
        self.assertEqual(result, 1)
        self.assertIn("b.png", errors)
        self.assertIn("a.png", output)

    def test_mcp_file_tools_validate_and_dispatch(self):
        for tool in mcp.TOOLS:
            if tool["name"] == "wiki_file_info":
                self.assertTrue(tool["annotations"]["readOnlyHint"])
        with patch.object(mcp, "run_cli", return_value=(0, "ok")) as run:
            ok, _ = mcp.call_tool("wiki_file_info", {"name": "A.png"})
            self.assertFalse(ok)
            self.assertEqual(run.call_args.args[0], "file-info")
            ok, _ = mcp.call_tool("wiki_upload_file", {
                "path": "a.png", "name": "A.png", "conflict": "rename",
                "summary": "s", "description": "d", "chunk_size": 8, "ignore_warnings": True,
            })
            self.assertFalse(ok)
            self.assertEqual(run.call_args.args[0], "upload")
            kwargs = run.call_args.kwargs
            self.assertEqual((kwargs["files"], kwargs["name"], kwargs["text"]), (["a.png"], ["A.png"], "d"))
            ok, _ = mcp.call_tool("wiki_upload_files", {"files": ["a.png", "b.png"], "names": ["A", "B"]})
            self.assertFalse(ok)
            self.assertEqual(run.call_args.args[0], "upload-many")
            ok, _ = mcp.call_tool("wiki_update_file_description",
                                  {"name": "A.png", "text": "t", "summary": "s"})
            self.assertFalse(ok)
            self.assertEqual(run.call_args.args[0], "update-file")
        for name, arguments in (
            ("wiki_file_info", {}),
            ("wiki_upload_file", {"path": "a.png", "conflict": "bad"}),
            ("wiki_upload_file", {"path": "a.png", "chunk_size": 0}),
            ("wiki_upload_files", {"files": []}),
            ("wiki_upload_files", {"files": ["a.png"], "names": []}),
            ("wiki_update_file_description", {"name": "A.png", "text": "t"}),
        ):
            with self.subTest(name=name, arguments=arguments):
                self.assertTrue(mcp.call_tool(name, arguments)[0])


class LoginServerTests(IsolatedSettingsTest):
    def start(self, login):
        state = login_page.LoginState()
        handler = type("TestLoginHandler", (login_page.LoginHandler,), {"state": state})
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        state.port = server.server_address[1]
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        self.addCleanup(server.server_close)
        self.addCleanup(worker.join)
        self.addCleanup(server.shutdown)
        patcher = patch.object(login_page, "login", side_effect=login)
        patcher.start()
        self.addCleanup(patcher.stop)
        return state, server

    def request(self, server, path, data=None, host=None):
        body = urllib.parse.urlencode(data).encode() if data is not None else None
        req = urllib.request.Request(f"http://127.0.0.1:{server.server_address[1]}{path}", data=body)
        if host is not None:
            req.add_header("Host", host)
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

    def test_non_loopback_host_header_is_rejected(self):
        state, server = self.start(lambda name, password: "User")
        self.assertEqual(self.request(server, f"/{state.nonce}/", host="evil.example")[0], 404)
        self.assertEqual(self.request(server, f"/{state.nonce}/", {
            "nonce": state.nonce, "user": "u", "password": "p",
        }, host="evil.example")[0], 404)
        login_page.login.assert_not_called()

    def test_browser_settings_save_and_invalid_form(self):
        state, server = self.start(lambda name, password: "User")
        fields = {"nonce": state.nonce, "action": "settings", **settings.DEFAULTS, "search_limit": 19}
        self.assertEqual(self.request(server, f"/{state.nonce}/", {**fields, "read_attempts": 0})[0], 400)
        self.assertFalse(settings.SETTINGS_FILE.exists())
        status, body = self.request(server, f"/{state.nonce}/", fields)
        self.assertEqual(status, 200)
        self.assertIn("配置已保存", body)
        self.assertEqual(settings.read_settings()["search_limit"], 19)
        self.assertTrue(state.configured)
        self.assertTrue(state.done.wait(1))
        login_page.login.assert_not_called()

    def test_wrong_nonce_and_missing_fields_do_not_log_in(self):
        state, server = self.start(lambda name, password: "User")
        self.assertEqual(self.request(server, f"/{state.nonce}/", {"nonce": "wrong", "user": "u", "password": "p"})[0], 400)
        self.assertEqual(self.request(server, f"/{state.nonce}/", {"nonce": state.nonce, "user": "", "password": ""})[0], 400)
        login_page.login.assert_not_called()

    def test_login_failure_is_shown_and_not_saved(self):
        def fail(name, password):
            raise CliError("bad password")
        state, server = self.start(fail)
        status, page = self.request(server, f"/{state.nonce}/", {"nonce": state.nonce, "user": "u", "password": "p"})
        self.assertEqual(status, 400)
        self.assertIn("bad password", page)
        self.assertFalse(state.done.is_set())

    def test_logout_page_removes_session_and_finishes(self):
        state, server = self.start(lambda name, password: "User")
        with patch.object(login_page, "delete_session", return_value=True) as delete:
            status, page = self.request(server, f"/{state.nonce}/", {"nonce": state.nonce, "action": "logout"})
        self.assertEqual(status, 200)
        self.assertIn("Saved session removed", page)
        delete.assert_called_once_with()
        self.assertTrue(state.logged_out)
        self.assertTrue(state.done.wait(1))

    def test_login_saves_encrypted_session_and_checks_rights(self):
        client = Mock()
        client.whoami.return_value = {"name": "User", "rights": ["edit"]}
        with patch.object(login_page, "Api", return_value=client), patch.object(login_page, "save_session") as save:
            self.assertEqual(login_page.login("User@AzSkills", "secret"), "User")
        client.login.assert_called_once_with("User@AzSkills", "secret")
        save.assert_called_once_with(client.cookies)
        client.whoami.return_value = {"name": "User", "rights": []}
        with patch.object(login_page, "Api", return_value=client), patch.object(login_page, "save_session") as save, self.assertRaises(CliError):
            login_page.login("User@AzSkills", "secret")
        save.assert_not_called()

    def test_cli_login_opens_the_same_browser_page(self):
        with patch.object(cli, "open_login", return_value=("User", "http://127.0.0.1/")) as opener, \
                contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(cli.main(["--command", "login"]), 0)
        opener.assert_called_once_with()
        self.assertIn("saved encrypted session for User", output.getvalue())

    @staticmethod
    def submit(url, fields):
        nonce = urllib.parse.urlparse(url).path.strip("/")
        body = urllib.parse.urlencode({"nonce": nonce, **fields}).encode()
        with urllib.request.urlopen(urllib.request.Request(url, data=body)) as response:
            response.read()

    def test_open_login_reports_browser_failure_and_timeout(self):
        with patch.object(login_page.webbrowser, "open", return_value=False), \
                contextlib.redirect_stderr(io.StringIO()) as errors, self.assertRaises(CliError) as caught:
            login_page.open_login(timeout=0)
        self.assertIn("Browser launch failed", errors.getvalue())
        self.assertIn("timed out", str(caught.exception))

    def test_open_login_returns_logged_in_user(self):
        with patch.object(login_page.webbrowser, "open", side_effect=lambda url: self.submit(url, {"user": "u", "password": "p"}) or True), \
                patch.object(login_page, "login", return_value="User"):
            user, _ = login_page.open_login(timeout=5)
        self.assertEqual(user, "User")

    def test_open_login_finishes_after_page_logout(self):
        with patch.object(login_page.webbrowser, "open", side_effect=lambda url: self.submit(url, {"action": "logout"}) or True), \
                patch.object(login_page, "delete_session", return_value=False):
            user, _ = login_page.open_login(timeout=5)
        self.assertIsNone(user)

    def test_open_login_finishes_after_settings_and_uses_configured_timeout(self):
        settings.update_settings({"login_timeout": 90})
        original_wait = threading.Event.wait
        waits = []

        def record_wait(event, timeout=None):
            waits.append(timeout)
            return original_wait(event, timeout)

        with patch.object(login_page.webbrowser, "open", side_effect=lambda url: self.submit(
                url, {"action": "settings", **settings.DEFAULTS, "search_limit": 18}) or True), \
                patch.object(threading.Event, "wait", record_wait):
            user, _ = login_page.open_login()
        self.assertIsNone(user)
        self.assertIn(90, waits)
        self.assertEqual(settings.read_settings()["search_limit"], 18)

    def test_mcp_handshake_lists_tools_and_reads_manifest_version(self):
        requests = [
            {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
            {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "wiki_login", "arguments": {}}},
            {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "wiki_get", "arguments": {"title": "Weapons"}}},
        ]
        stdin = io.StringIO("".join(json.dumps(item) + "\n" for item in requests))
        stdout = io.StringIO()
        stdin.reconfigure = Mock()
        stdout.reconfigure = Mock()
        with patch.object(mcp.sys, "stdin", stdin), patch.object(mcp.sys, "stdout", stdout), \
                patch.object(mcp, "open_login", return_value=("User", "http://127.0.0.1/")), \
                patch.object(mcp, "run_cli", return_value=(0, "<!-- Weapons revid=42 -->\nold")):
            mcp.main()
        replies = [json.loads(line) for line in stdout.getvalue().splitlines()]
        manifest = json.loads((SCRIPTS.parent / ".codex-plugin/plugin.json").read_text(encoding="utf-8"))
        self.assertEqual(replies[0]["result"]["serverInfo"]["name"], "brotato-wiki")
        self.assertEqual(replies[0]["result"]["serverInfo"]["version"], manifest["version"])
        names = [tool["name"] for tool in replies[1]["result"]["tools"]]
        self.assertEqual(names, [
            "wiki_login", "wiki_check", "wiki_get", "wiki_search",
            "wiki_get_entry", "wiki_preview_entry", "wiki_edit_entry",
            "wiki_add_data_entry", "wiki_edit_section", "wiki_insert_index_row",
            "wiki_create_page", "wiki_plan_new_entry",
            "wiki_logout", "wiki_settings_read", "wiki_settings_update",
            "wiki_file_info", "wiki_upload_file", "wiki_upload_files",
            "wiki_update_file_description",
        ])
        self.assertFalse(replies[2]["result"]["isError"])
        self.assertIn("User", replies[2]["result"]["content"][0]["text"])
        self.assertFalse(replies[3]["result"]["isError"])
        self.assertIn("revid=42", replies[3]["result"]["content"][0]["text"])

    def test_mcp_exposes_no_write_tools(self):
        names = {tool["name"] for tool in mcp.TOOLS}
        self.assertNotIn("wiki_publish", names)
        self.assertNotIn("wiki_edit", names)

    def test_mcp_entry_tools_validate_arguments_and_delegate(self):
        tools = {tool["name"]: tool for tool in mcp.TOOLS}
        self.assertTrue(tools["wiki_get_entry"]["annotations"]["readOnlyHint"])
        self.assertTrue(tools["wiki_preview_entry"]["annotations"]["readOnlyHint"])
        self.assertTrue(tools["wiki_edit_entry"]["annotations"]["destructiveHint"])
        self.assertEqual(
            set(tools["wiki_edit_entry"]["inputSchema"]["required"]),
            {"title", "key", "base_revid", "replacement", "summary"},
        )
        calls = []
        with patch.object(mcp, "run_cli", side_effect=lambda command, **options: calls.append((command, options)) or (0, "ok")):
            self.assertEqual(mcp.call_tool("wiki_get_entry", {"title": "Template:Weapon Data", "key": "flaming bat"}),
                             (False, "ok"))
            self.assertEqual(mcp.call_tool("wiki_preview_entry", {
                "title": "Template:Weapon Data", "key": "flaming bat", "base_revid": 42, "replacement": "|flaming bat = x\n",
            }), (False, "ok"))
            self.assertEqual(mcp.call_tool("wiki_edit_entry", {
                "title": "Template:Weapon Data", "key": "flaming bat", "base_revid": 42,
                "replacement": "|flaming bat = x\n", "summary": "Update one entry",
            }), (False, "ok"))
        self.assertEqual([command for command, _ in calls], ["get-entry", "preview-entry", "edit-entry"])
        self.assertEqual(calls[2][1]["summary"], "Update one entry")
        self.assertEqual(calls[2][1]["base"], 42)
        for name, arguments in (
            ("wiki_get_entry", {"title": "Template:Weapon Data"}),
            ("wiki_preview_entry", {"title": "T", "key": "k", "base_revid": 0, "replacement": "x"}),
            ("wiki_preview_entry", {"title": "T", "key": "k", "base_revid": 1, "replacement": " "}),
            ("wiki_edit_entry", {"title": "T", "key": "k", "base_revid": 1, "replacement": "x", "summary": " "}),
        ):
            with self.subTest(name=name, arguments=arguments):
                self.assertTrue(mcp.call_tool(name, arguments)[0])

    def test_mcp_page_tools_validate_and_delegate(self):
        tools = {tool["name"]: tool for tool in mcp.TOOLS}
        self.assertTrue(tools["wiki_plan_new_entry"]["annotations"]["readOnlyHint"])
        for name in ("wiki_add_data_entry", "wiki_edit_section", "wiki_insert_index_row", "wiki_create_page"):
            self.assertTrue(tools[name]["annotations"]["destructiveHint"], name)
        calls = []
        with patch.object(mcp, "run_cli",
                          side_effect=lambda command, **options: calls.append((command, options)) or (0, "ok")):
            cases = [
                ("wiki_add_data_entry", {"title": "Template:Item Data", "key": "Axe", "base_revid": 9,
                                         "entry": "|Axe = 1\n", "summary": "Add Axe"}, "add-entry"),
                ("wiki_edit_section", {"title": "Items", "section": "Items List", "base_revid": 9,
                                       "replacement": "body\n", "summary": "Rewrite list"}, "edit-section"),
                ("wiki_insert_index_row", {"title": "Items", "kind": "item", "name": "Axe", "anchor": "Acid",
                                           "base_revid": 9, "summary": "Add row"}, "add-row"),
                ("wiki_create_page", {"title": "Axe", "kind": "item", "summary": "New item"}, "create"),
                ("wiki_plan_new_entry", {"kind": "weapon", "title": "Bat"}, "plan-entry"),
            ]
            for name, arguments, command in cases:
                with self.subTest(name=name):
                    self.assertEqual(mcp.call_tool(name, arguments), (False, "ok"))
                    self.assertEqual(calls[-1][0], command)
        self.assertEqual(calls[2][1]["anchor"], "Acid")
        self.assertEqual(calls[2][1]["kind"], "item")
        self.assertEqual(calls[3][1]["kind"], "item")
        self.assertNotIn("text", calls[3][1])
        for name, arguments in (
            ("wiki_add_data_entry", {"title": "T", "key": "k", "base_revid": 0, "entry": "x", "summary": "s"}),
            ("wiki_add_data_entry", {"title": "T", "key": " ", "base_revid": 1, "entry": "x", "summary": "s"}),
            ("wiki_edit_section", {"title": "T", "section": " ", "base_revid": 1, "replacement": "x", "summary": "s"}),
            ("wiki_insert_index_row", {"title": "T", "kind": "boss", "name": "n", "anchor": "a",
                                       "base_revid": 1, "summary": "s"}),
            ("wiki_create_page", {"title": "T", "kind": "npc", "summary": "s"}),
            ("wiki_plan_new_entry", {"kind": "boss", "title": "T"}),
        ):
            with self.subTest(name=name, arguments=arguments):
                self.assertTrue(mcp.call_tool(name, arguments)[0])


if __name__ == "__main__":
    unittest.main()
