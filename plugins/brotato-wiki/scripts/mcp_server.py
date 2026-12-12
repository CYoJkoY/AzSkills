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

File tools cover images: ``wiki_file_info`` is read-only, while
``wiki_upload_file``, ``wiki_upload_files``, and
``wiki_update_file_description`` change File: pages. Uploads never retry
automatically, resolve same-name conflicts with an explicit policy, and
verify the saved sha1 and size by re-reading the file page.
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
        "name": "wiki_upload_file",
        "title": "上传单个文件",
        "description": (
            "Upload one local image to the wiki with chunking for large files, a same-name "
            "conflict policy, an optional summary, and a post-upload sha1/size re-read. "
            "Overwriting or ignoring a duplicate warning needs both summary and ignore_warnings."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Local image path."},
                "name": {"type": "string", "description": "Target file name; defaults to the local file name."},
                "conflict": {"type": "string", "enum": ["fail", "skip", "overwrite", "rename"], "default": "fail"},
                "summary": {"type": "string", "description": "Upload comment; required to replace an existing file."},
                "description": {"type": "string", "description": "New File: page wikitext, applied after a verified upload."},
                "chunk_size": {"type": "integer", "minimum": 1},
                "ignore_warnings": {"type": "boolean", "default": False},
            },
            "required": ["path"],
            "additionalProperties": False,
        },
        "annotations": {"destructiveHint": True, "idempotentHint": False},
    },
    {
        "name": "wiki_upload_files",
        "title": "批量上传文件",
        "description": (
            "Upload several local images in order, reporting each result. A failed file does "
            "not stop the rest; the tool reports errors per file."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "files": {"type": "array", "items": {"type": "string"}, "minItems": 1},
                "names": {"type": "array", "items": {"type": "string"}, "description": "Optional target name per file."},
                "conflict": {"type": "string", "enum": ["fail", "skip", "overwrite", "rename"], "default": "fail"},
                "summary": {"type": "string"},
                "chunk_size": {"type": "integer", "minimum": 1},
                "ignore_warnings": {"type": "boolean", "default": False},
            },
            "required": ["files"],
            "additionalProperties": False,
        },
        "annotations": {"destructiveHint": True, "idempotentHint": False},
    },
    {
        "name": "wiki_update_file_description",
        "title": "更新文件描述页",
        "description": "Replace one File: page's wikitext with a summary, then re-read it to verify the saved text.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "name": {"type": "string", "description": "File name without the File: prefix."},
                "text": {"type": "string", "description": "New description wikitext."},
                "summary": {"type": "string"},
            },
            "required": ["name", "text", "summary"],
            "additionalProperties": False,
        },
        "annotations": {"destructiveHint": True, "idempotentHint": False},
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
                "conflict": "fail", "chunk_size": 4 * 1024 * 1024,
                "description_path": None, "ignore_warnings": False}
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
    if name in {"wiki_file_info", "wiki_update_file_description"}:
        target = arguments.get("name")
        if not isinstance(target, str) or not target.strip():
            return True, f"{name} needs a file name."
        if name == "wiki_file_info":
            code, text = run_cli("file-info", name=[target.strip()])
            return code != 0, text
        text_value, summary = arguments.get("text"), arguments.get("summary")
        if not isinstance(text_value, str) or not text_value.strip():
            return True, "wiki_update_file_description needs the new description text."
        if not isinstance(summary, str) or not summary.strip():
            return True, "wiki_update_file_description needs a summary."
        code, text = run_cli("update-file", name=[target.strip()], text=text_value,
                             summary=summary.strip())
        return code != 0, text
    if name in {"wiki_upload_file", "wiki_upload_files"}:
        conflict = arguments.get("conflict", "fail")
        if conflict not in {"fail", "skip", "overwrite", "rename"}:
            return True, "conflict must be fail, skip, overwrite, or rename."
        chunk = arguments.get("chunk_size", 4 * 1024 * 1024)
        if not isinstance(chunk, int) or isinstance(chunk, bool) or chunk < 1:
            return True, "chunk_size must be a positive integer."
        summary = arguments.get("summary")
        if summary is not None and (not isinstance(summary, str) or not summary.strip()):
            return True, "summary must be non-empty text when supplied."
        ignore = arguments.get("ignore_warnings", False)
        if not isinstance(ignore, bool):
            return True, "ignore_warnings must be a boolean."
        options = {"conflict": conflict, "chunk_size": chunk, "ignore_warnings": ignore}
        if isinstance(summary, str):
            options["summary"] = summary.strip()
        if name == "wiki_upload_file":
            path = arguments.get("path")
            if not isinstance(path, str) or not path.strip():
                return True, "wiki_upload_file needs a local path."
            target = arguments.get("name")
            if target is not None and (not isinstance(target, str) or not target.strip()):
                return True, "name must be non-empty text when supplied."
            description = arguments.get("description")
            if description is not None and (not isinstance(description, str) or not description.strip()):
                return True, "description must be non-empty wikitext when supplied."
            options["files"] = [path.strip()]
            if isinstance(target, str):
                options["name"] = [target.strip()]
            if isinstance(description, str):
                options["text"] = description
            code, text = run_cli("upload", **options)
            return code != 0, text
        files = arguments.get("files")
        if not isinstance(files, list) or not files or not all(
                isinstance(item, str) and item.strip() for item in files):
            return True, "wiki_upload_files needs a non-empty list of local paths."
        names = arguments.get("names")
        if names is not None:
            if not isinstance(names, list) or len(names) != len(files) or not all(
                    isinstance(item, str) and item.strip() for item in names):
                return True, "names must contain one non-empty name per file when supplied."
            options["name"] = [item.strip() for item in names]
        options["files"] = [item.strip() for item in files]
        code, text = run_cli("upload-many", **options)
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
