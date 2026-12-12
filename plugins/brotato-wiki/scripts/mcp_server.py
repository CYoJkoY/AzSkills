#!/usr/bin/env python3
"""Stdio MCP server exposing the Brotato Wiki browser login.

The ``wiki_login`` tool starts a one-shot page on this machine's loopback
interface. The page submits the BotPasswords login name and password to this
process, which authenticates through the MediaWiki API and saves the session
with the same DPAPI encryption as ``wiki.py login``. Only loopback clients can
reach the page, each run uses a fresh URL nonce, and the password is never
written to disk or echoed back. The page, handler, and browser opener live in
``wiki.py`` so the CLI ``login`` command and this tool share one flow.
"""

from __future__ import annotations

import json
import sys

from wiki import CliError, open_login

PROTOCOL_VERSION = "2024-11-05"

TOOL = {
    "name": "wiki_login",
    "description": (
        "Open a local login page for Brotato Wiki. Sign in there with a "
        "BotPasswords name and password; the saved session is encrypted with "
        "Windows DPAPI for later CLI use."
    ),
    "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
}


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
            "serverInfo": {"name": "brotato-wiki", "version": "2.3.0"},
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
