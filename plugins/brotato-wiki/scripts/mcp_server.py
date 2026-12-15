#!/usr/bin/env python3
"""Stdio MCP server exposing Brotato Wiki login, read, and entry-edit tools.

``wiki_login`` starts a one-shot page on this machine's loopback interface.
The page submits the BotPasswords login name and password to this process,
which authenticates through the MediaWiki API and saves the session with the
same DPAPI encryption as ``wiki.py login``. Only loopback clients can reach
the page, each run uses a fresh URL nonce, and the password is never written
to disk or echoed back.

``wiki_check``, ``wiki_get``, ``wiki_search``, ``wiki_get_entry``, and
``wiki_preview_entry`` are read-only: they reuse the CLI commands and never
save a page. ``wiki_edit_entry`` changes exactly one named entry in a shared
data template. It requires the revision returned by ``wiki_get_entry`` and an
edit summary, keeps every other entry unchanged, and re-reads the page after
saving. ``wiki_add_data_entry``, ``wiki_edit_section``, ``wiki_insert_index_row``,
and ``wiki_create_page`` follow the same one-edit-at-a-time rules for new
entries, article sections, index rows, and brand-new pages.
``wiki_plan_new_entry`` only returns the staged plan for a new item, weapon, or
character. Whole-page ``publish`` stays in the CLI.

File tools cover images without uploading them: ``wiki_file_info`` reads one
File: page and ``wiki_plan_upload`` writes a manual-upload checklist under
docs/. API uploads are blocked, so the human uploads the files in the wiki
browser.
"""

from __future__ import annotations

import argparse
import contextlib
import io
import json
import sys
from pathlib import Path

from wiki_lib import cli as cli_module
from wiki_lib.errors import ApiError, CliError
from wiki_lib.login_page import open_login
from wiki_lib.settings import PROPERTIES, read_settings, settings_result, update_settings

PROTOCOL_VERSIONS = (
    "2025-11-25",
    "2025-06-18",
    "2025-03-26",
    "2024-11-05",
)
PROTOCOL_VERSION = PROTOCOL_VERSIONS[0]
MANIFEST = Path(__file__).resolve().parent.parent / ".codex-plugin" / "plugin.json"

TOOLS = [
    {
        "name": "wiki_login",
        "title": "登录与配置（打开本地页面）",
        "description": (
            "Open a local login page for Brotato Wiki. Sign in there with a "
            "BotPasswords name and password; the saved session is encrypted with "
            "Windows DPAPI for later CLI use."
        ),
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "wiki_check",
        "title": "检查连接与编辑权限",
        "description": (
            "Check wiki reachability, saved or environment login, and edit rights "
            "without changing any page."
        ),
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "wiki_get",
        "description": "Read one Brotato Wiki page's current wikitext and revision ID.",
        "inputSchema": {
            "type": "object",
            "properties": {"title": {"type": "string", "description": "Exact page title."}},
            "required": ["title"],
            "additionalProperties": False,
        },
    },
    {
        "name": "wiki_search",
        "description": "Search Brotato Wiki page titles by text.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Search text."},
                "limit": {"type": "integer", "minimum": 1, "maximum": 50},
            },
            "required": ["query"],
            "additionalProperties": False,
        },
    },
    {
        "name": "wiki_get_entry",
        "title": "读取单个条目",
        "description": (
            "Read one named entry from Template:Character Data, Template:Item Data, "
            "or Template:Weapon Data together with the page revision ID."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "Exact data-template page title."},
                "key": {"type": "string", "description": "Exact entry key, such as a weapon name."},
            },
            "required": ["title", "key"],
            "additionalProperties": False,
        },
        "annotations": {"readOnlyHint": True},
    },
    {
        "name": "wiki_preview_entry",
        "title": "预览单个条目修改",
        "description": (
            "Replace one entry in memory and return the diff plus rendered preview. "
            "Requires the base revision from wiki_get_entry; saves nothing."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "title": {"type": "string"},
                "key": {"type": "string"},
                "base_revid": {"type": "integer", "minimum": 1},
                "replacement": {"type": "string", "description": "Exactly one top-level entry with the same key."},
            },
            "required": ["title", "key", "base_revid", "replacement"],
            "additionalProperties": False,
        },
        "annotations": {"readOnlyHint": True},
    },
    {
        "name": "wiki_edit_entry",
        "title": "保存单个条目修改",
        "description": (
            "Save exactly one entry change. Refuses when the live revision differs from "
            "base_revid, preserves all other entries, and verifies the saved revision."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "title": {"type": "string"},
                "key": {"type": "string"},
                "base_revid": {"type": "integer", "minimum": 1},
                "replacement": {"type": "string", "description": "Exactly one top-level entry with the same key."},
                "summary": {"type": "string", "description": "What changed in this one entry and why."},
            },
            "required": ["title", "key", "base_revid", "replacement", "summary"],
            "additionalProperties": False,
        },
        "annotations": {"destructiveHint": True, "idempotentHint": False},
    },
    {
        "name": "wiki_add_data_entry",
        "title": "新增单个数据模板条目",
        "description": (
            "Insert exactly one new entry into a shared data template just before its "
            "top-level #default branch. Requires the current base revision and refuses "
            "duplicate keys."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "Exact data-template page title."},
                "key": {"type": "string", "description": "Exact new entry key."},
                "base_revid": {"type": "integer", "minimum": 1},
                "entry": {"type": "string", "description": "Exactly one top-level entry with the requested key."},
                "summary": {"type": "string", "description": "What was added and why."},
            },
            "required": ["title", "key", "base_revid", "entry", "summary"],
            "additionalProperties": False,
        },
        "annotations": {"destructiveHint": True, "idempotentHint": False},
    },
    {
        "name": "wiki_edit_section",
        "title": "替换文章章节正文",
        "description": (
            "Replace the body of one uniquely named == section == while keeping its heading "
            "and every other section. Requires the current base revision and a summary."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "Exact article page title."},
                "section": {"type": "string", "description": "Exact heading title without the equals signs."},
                "base_revid": {"type": "integer", "minimum": 1},
                "replacement": {"type": "string", "description": "New body for that section."},
                "summary": {"type": "string"},
            },
            "required": ["title", "section", "base_revid", "replacement", "summary"],
            "additionalProperties": False,
        },
        "annotations": {"destructiveHint": True, "idempotentHint": False},
    },
    {
        "name": "wiki_insert_index_row",
        "title": "插入索引页表格行",
        "description": (
            "Insert one TableRowItem/Weapon/Character row into the matching Items, Weapons, or "
            "Characters index page before an existing anchor row. Requires the base revision."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "Items, Weapons, or Characters."},
                "kind": {"type": "string", "enum": ["item", "weapon", "character"]},
                "name": {"type": "string", "description": "Page name for the new row."},
                "anchor": {"type": "string", "description": "Existing row page name to insert before."},
                "base_revid": {"type": "integer", "minimum": 1},
                "summary": {"type": "string"},
            },
            "required": ["title", "kind", "name", "anchor", "base_revid", "summary"],
            "additionalProperties": False,
        },
        "annotations": {"destructiveHint": True, "idempotentHint": False},
    },
    {
        "name": "wiki_create_page",
        "title": "创建新条目页",
        "description": (
            "Create a page that does not exist yet using createonly. Uses the page-family "
            "starter when no text is supplied; refuses to overwrite an existing page."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "Exact new page title."},
                "kind": {"type": "string", "enum": ["item", "weapon", "character", "enemy", "elite", "boss"]},
                "text": {"type": "string", "description": "Optional full page wikitext; defaults to the starter."},
                "summary": {"type": "string"},
            },
            "required": ["title", "kind", "summary"],
            "additionalProperties": False,
        },
        "annotations": {"destructiveHint": True, "idempotentHint": False},
    },
    {
        "name": "wiki_plan_new_entry",
        "title": "规划新条目分步更新",
        "description": (
            "Return the ordered create-page, add-data-entry, insert-index-row plan for a new "
            "item, weapon, or character. Changes nothing."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "kind": {"type": "string", "enum": ["item", "weapon", "character"]},
                "title": {"type": "string", "description": "New page title."},
                "anchor": {"type": "string", "description": "Optional existing index row to insert before."},
            },
            "required": ["kind", "title"],
            "additionalProperties": False,
        },
        "annotations": {"readOnlyHint": True},
    },
]

TOOLS.extend([
    {
        "name": "wiki_logout",
        "title": "退出并移除本地会话",
        "description": "Remove this Windows user's saved wiki session. Wiki pages are unchanged.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "wiki_settings_read",
        "title": "读取插件配置",
        "description": "Read the shared local preferences and native settings layout without network access.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
        "annotations": {"readOnlyHint": True},
        "outputSchema": {
            "type": "object", "properties": {
                "schema": {"type": "object"}, "values": {"type": "object"},
                "layout": {"type": "array", "items": {"type": "object"}},
            }, "required": ["schema", "values"],
        },
    },
    {
        "name": "wiki_settings_update",
        "title": "保存插件配置",
        "description": "Validate and persist changed local preferences, effective on the next operation.",
        "inputSchema": {
            "type": "object", "properties": {
                "set": {"type": "object", "properties": PROPERTIES,
                        "minProperties": 1, "additionalProperties": False},
            }, "required": ["set"], "additionalProperties": False,
        },
        "outputSchema": {"type": "object", "properties": {"values": {"type": "object"}}, "required": ["values"]},
    },
    {
        "name": "wiki_file_info",
        "title": "查看文件信息",
        "description": "Read one File: page's size, sha1, uploader, timestamp, and URL without changing anything.",
        "inputSchema": {
            "type": "object",
            "properties": {"name": {"type": "string", "description": "File name without the File: prefix."}},
            "required": ["name"],
            "additionalProperties": False,
        },
        "annotations": {"readOnlyHint": True},
    },
    {
        "name": "wiki_plan_upload",
        "title": "生成人工上传清单",
        "description": (
            "Write a Markdown checklist of local images for the human to upload in the wiki "
            "browser. Nothing is uploaded; API uploads are blocked."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "files": {"type": "array", "items": {"type": "string"}, "minItems": 1},
                "names": {"type": "array", "items": {"type": "string"}, "description": "Optional target name per file."},
                "output": {"type": "string", "description": "Checklist path, normally under docs/."},
                "purpose": {"type": "string", "description": "Where each file is used."},
                "source": {"type": "string", "description": "Where the file came from and its license."},
                "note": {"type": "string", "description": "Anything the uploader needs to know."},
                "force": {"type": "boolean", "default": False},
            },
            "required": ["files", "output"],
            "additionalProperties": False,
        },
        "annotations": {"readOnlyHint": False},
    },
])
SETTINGS_CAPABILITY = {"readTool": "wiki_settings_read", "updateTool": "wiki_settings_update"}
SERVER_CAPABILITIES = {
    "tools": {},
    "extensions": {"openai/settings": SETTINGS_CAPABILITY},
    "experimental": {"openai/settings": SETTINGS_CAPABILITY},
}


def manifest_version() -> str:
    try:
        data = json.loads(MANIFEST.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return "0.0.0"
    version = data.get("version") if isinstance(data, dict) else None
    return version if isinstance(version, str) and version else "0.0.0"


def run_cli(command: str, **options: object) -> tuple[int, str]:
    """Run one CLI command in-process and capture its printed report."""
    defaults = {"title": None, "path": None, "key": None, "text": None,
                "section": None, "anchor": None, "kind": "item",
                "limit": read_settings()["search_limit"], "summary": None, "base": None,
                "force": False, "files": None, "name": None,
                "purpose": None, "source": None, "output": None, "note": None,
                "description_path": None}
    args = argparse.Namespace(command=command, **{**defaults, **options})
    output, errors = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(output), contextlib.redirect_stderr(errors):
        code = cli_module.COMMANDS[command](args)
    text = (output.getvalue() + errors.getvalue()).strip()
    return code, text or "(no output)"


def call_tool(name: str, arguments: dict) -> tuple[bool, str]:
    if name == "wiki_check":
        code, text = run_cli("check")
        return code != 0, text
    if name == "wiki_logout":
        code, text = run_cli("logout")
        return code != 0, text
    if name == "wiki_get":
        title = arguments.get("title")
        if not isinstance(title, str) or not title.strip():
            return True, "wiki_get needs a title."
        code, text = run_cli("get", title=title.strip())
        return code != 0, text
    if name == "wiki_search":
        query = arguments.get("query")
        if not isinstance(query, str) or not query.strip():
            return True, "wiki_search needs a query."
        limit = arguments.get("limit", read_settings()["search_limit"])
        if not isinstance(limit, int) or isinstance(limit, bool) or not 1 <= limit <= 50:
            return True, "limit must be an integer from 1 to 50."
        code, text = run_cli("search", title=query.strip(), limit=limit)
        return code != 0, text
    if name in {"wiki_get_entry", "wiki_preview_entry", "wiki_edit_entry"}:
        title, key = arguments.get("title"), arguments.get("key")
        if not isinstance(title, str) or not title.strip() or not isinstance(key, str) or not key.strip():
            return True, f"{name} needs a title and a key."
        if name == "wiki_get_entry":
            code, text = run_cli("get-entry", title=title.strip(), key=key.strip())
            return code != 0, text
        base, replacement = arguments.get("base_revid"), arguments.get("replacement")
        if not isinstance(base, int) or isinstance(base, bool) or base < 1:
            return True, "base_revid must be the positive revision ID from wiki_get_entry."
        if not isinstance(replacement, str) or not replacement.strip():
            return True, "replacement must contain exactly one entry with the requested key."
        if name == "wiki_preview_entry":
            code, text = run_cli("preview-entry", title=title.strip(), key=key.strip(),
                                 text=replacement, base=base)
            return code != 0, text
        summary = arguments.get("summary")
        if not isinstance(summary, str) or not summary.strip():
            return True, "wiki_edit_entry needs a summary describing this one entry change."
        code, text = run_cli("edit-entry", title=title.strip(), key=key.strip(),
                             text=replacement, base=base, summary=summary.strip())
        return code != 0, text
    if name in {"wiki_add_data_entry", "wiki_edit_section", "wiki_insert_index_row"}:
        title = arguments.get("title")
        if not isinstance(title, str) or not title.strip():
            return True, f"{name} needs a title."
        base = arguments.get("base_revid")
        if not isinstance(base, int) or isinstance(base, bool) or base < 1:
            return True, "base_revid must be the positive revision ID from a recent read."
        summary = arguments.get("summary")
        if not isinstance(summary, str) or not summary.strip():
            return True, f"{name} needs a summary."
        if name == "wiki_add_data_entry":
            key, entry = arguments.get("key"), arguments.get("entry")
            if not isinstance(key, str) or not key.strip():
                return True, "wiki_add_data_entry needs a key."
            if not isinstance(entry, str) or not entry.strip():
                return True, "entry must contain exactly one entry with the requested key."
            code, text = run_cli("add-entry", title=title.strip(), key=key.strip(),
                                 text=entry, base=base, summary=summary.strip())
            return code != 0, text
        if name == "wiki_edit_section":
            section, replacement = arguments.get("section"), arguments.get("replacement")
            if not isinstance(section, str) or not section.strip():
                return True, "wiki_edit_section needs a section heading title."
            if not isinstance(replacement, str) or not replacement.strip():
                return True, "replacement must contain the new section body."
            code, text = run_cli("edit-section", title=title.strip(), section=section.strip(),
                                 text=replacement, base=base, summary=summary.strip())
            return code != 0, text
        kind, row_name, anchor = arguments.get("kind"), arguments.get("name"), arguments.get("anchor")
        if kind not in {"item", "weapon", "character"}:
            return True, "kind must be item, weapon, or character."
        for label, value in (("name", row_name), ("anchor", anchor)):
            if not isinstance(value, str) or not value.strip():
                return True, f"wiki_insert_index_row needs {label}."
        code, text = run_cli("add-row", title=title.strip(), kind=kind, key=row_name.strip(),
                             anchor=anchor.strip(), base=base, summary=summary.strip())
        return code != 0, text
    if name == "wiki_create_page":
        title, kind, summary = arguments.get("title"), arguments.get("kind"), arguments.get("summary")
        text = arguments.get("text")
        if not isinstance(title, str) or not title.strip():
            return True, "wiki_create_page needs a title."
        if kind not in {"item", "weapon", "character", "enemy", "elite", "boss"}:
            return True, "kind must be one of item, weapon, character, enemy, elite, boss."
        if not isinstance(summary, str) or not summary.strip():
            return True, "wiki_create_page needs a summary."
        if text is not None and (not isinstance(text, str) or not text.strip()):
            return True, "text must be non-empty wikitext when supplied."
        options = {"title": title.strip(), "kind": kind, "summary": summary.strip()}
        if text is not None:
            options["text"] = text
        code, result = run_cli("create", **options)
        return code != 0, result
    if name == "wiki_plan_new_entry":
        kind, title = arguments.get("kind"), arguments.get("title")
        anchor = arguments.get("anchor")
        if kind not in {"item", "weapon", "character"}:
            return True, "kind must be item, weapon, or character."
        if not isinstance(title, str) or not title.strip():
            return True, "wiki_plan_new_entry needs a title."
        if anchor is not None and (not isinstance(anchor, str) or not anchor.strip()):
            return True, "anchor must be a non-empty page name when supplied."
        options = {"title": title.strip(), "kind": kind}
        if anchor is not None:
            options["anchor"] = anchor.strip()
        code, text = run_cli("plan-entry", **options)
        return code != 0, text
    if name == "wiki_file_info":
        target = arguments.get("name")
        if not isinstance(target, str) or not target.strip():
            return True, f"{name} needs a file name."
        code, text = run_cli("file-info", name=[target.strip()])
        return code != 0, text
    if name == "wiki_plan_upload":
        files = arguments.get("files")
        if not isinstance(files, list) or not files or not all(
                isinstance(item, str) and item.strip() for item in files):
            return True, "wiki_plan_upload needs a non-empty list of local paths."
        output = arguments.get("output")
        if not isinstance(output, str) or not output.strip():
            return True, "wiki_plan_upload needs an output checklist path."
        options: dict[str, object] = {"files": [item.strip() for item in files], "output": output.strip()}
        names = arguments.get("names")
        if names is not None:
            if not isinstance(names, list) or len(names) != len(files) or not all(
                    isinstance(item, str) and item.strip() for item in names):
                return True, "names must contain one non-empty name per file when supplied."
            options["name"] = [item.strip() for item in names]
        for key in ("purpose", "source", "note"):
            value = arguments.get(key)
            if value is not None:
                if not isinstance(value, str):
                    return True, f"{key} must be text when supplied."
                options[key] = value
        if arguments.get("force"):
            options["force"] = True
        code, text = run_cli("plan-upload", **options)
        return code != 0, text
    return True, "Unknown tool."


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
        requested = (request.get("params") or {}).get("protocolVersion")
        respond(id, {
            "protocolVersion": requested if requested in PROTOCOL_VERSIONS else PROTOCOL_VERSION,
            "capabilities": SERVER_CAPABILITIES,
            "serverInfo": {"name": "brotato-wiki", "version": manifest_version()},
        })
    elif method == "ping":
        respond(id, {})
    elif method == "tools/list":
        respond(id, {"tools": TOOLS})
    elif method == "tools/call":
        params = request.get("params") or {}
        name = params.get("name")
        arguments = params.get("arguments") or {}
        if not isinstance(arguments, dict):
            fail(id, -32602, "Tool arguments must be an object.")
            return
        if name in {"wiki_settings_read", "wiki_settings_update"}:
            try:
                if name == "wiki_settings_read":
                    if arguments:
                        raise CliError("Reading settings takes no arguments.")
                    data = settings_result()
                else:
                    if set(arguments) != {"set"}:
                        raise CliError("Updating settings requires only a set object.")
                    data = {"values": update_settings(arguments["set"])}
                respond(id, {"content": [{"type": "text", "text": json.dumps(data, ensure_ascii=False)}],
                             "structuredContent": data, "isError": False})
            except (CliError, OSError) as error:
                respond(id, {"content": [{"type": "text", "text": str(error)}], "isError": True})
            return
        if name == "wiki_login":
            try:
                user, _ = open_login()
            except (CliError, OSError) as error:
                respond(id, {"content": [{"type": "text", "text": str(error)}], "isError": True})
                return
            text = f"Saved an encrypted Brotato Wiki session for {user}." if user else "Local preferences or saved session updated."
            respond(id, {"content": [{"type": "text", "text": text}], "isError": False})
            return
        if name not in {tool["name"] for tool in TOOLS}:
            respond(id, {"content": [{"type": "text", "text": "Unknown tool."}], "isError": True})
            return
        try:
            is_error, text = call_tool(name, arguments if isinstance(arguments, dict) else {})
        except (CliError, ApiError, OSError) as error:
            is_error, text = True, str(error)
        respond(id, {"content": [{"type": "text", "text": text}], "isError": is_error})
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
