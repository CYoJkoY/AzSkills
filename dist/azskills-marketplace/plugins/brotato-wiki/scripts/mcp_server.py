#!/usr/bin/env python3
"""Stdio MCP server exposing Brotato Wiki login and read-only tools.

``wiki_login`` starts a one-shot page on this machine's loopback interface.
The page submits the BotPasswords login name and password to this process,
which authenticates through the MediaWiki API and saves the session with the
same DPAPI encryption as ``wiki.py login``. Only loopback clients can reach
the page, each run uses a fresh URL nonce, and the password is never written
to disk or echoed back.

``wiki_check``, ``wiki_get``, and ``wiki_search`` are read-only: they reuse the
CLI commands and never save a page. Editing stays in the CLI, where the
revision-safe ``publish`` flow requires an explicit summary and approval.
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

PROTOCOL_VERSION = "2024-11-05"
MANIFEST = Path(__file__).resolve().parent.parent / ".codex-plugin" / "plugin.json"

TOOLS = [
    {
        "name": "wiki_login",
        "description": (
            "Open a local login page for Brotato Wiki. Sign in there with a "
            "BotPasswords name and password; the saved session is encrypted with "
            "Windows DPAPI for later CLI use."
        ),
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "wiki_check",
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
                "limit": {"type": "integer", "minimum": 1, "maximum": 50, "default": 10},
            },
            "required": ["query"],
            "additionalProperties": False,
        },
    },
]


def manifest_version() -> str:
    try:
        data = json.loads(MANIFEST.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return "0.0.0"
    version = data.get("version") if isinstance(data, dict) else None
    return version if isinstance(version, str) and version else "0.0.0"


def run_cli(command: str, **options: object) -> tuple[int, str]:
    """Run one CLI command in-process and capture its printed report."""
    defaults = {"title": None, "path": None, "limit": 10, "summary": None, "base": None, "force": False}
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
        limit = arguments.get("limit", 10)
        if not isinstance(limit, int) or isinstance(limit, bool) or not 1 <= limit <= 50:
            return True, "limit must be an integer from 1 to 50."
        code, text = run_cli("search", title=query.strip(), limit=limit)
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
        respond(id, {
            "protocolVersion": PROTOCOL_VERSION,
            "capabilities": {"tools": {}},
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
        if name == "wiki_login":
            try:
                user, _ = open_login()
            except (CliError, OSError) as error:
                respond(id, {"content": [{"type": "text", "text": str(error)}], "isError": True})
                return
            text = f"Saved an encrypted Brotato Wiki session for {user}." if user else "Removed the saved Brotato Wiki session."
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
