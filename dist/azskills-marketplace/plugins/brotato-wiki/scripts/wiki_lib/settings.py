"""Validated preferences shared by Codex settings, the browser page, and CLI."""

from __future__ import annotations

import json
import os
import secrets
import threading
from pathlib import Path

from .errors import CliError

SETTINGS_FILE = Path(os.environ.get("APPDATA", Path.home() / "AppData" / "Roaming")) / "AzSkills" / "BrotatoWiki" / "settings.json"
DEFAULTS = {"search_limit": 10, "request_timeout": 60, "read_attempts": 3, "login_timeout": 300}
PROPERTIES = {
    "search_limit": {"type": "integer", "title": "默认结果数量", "minimum": 1, "maximum": 50,
                     "description": "CLI 搜索、历史记录及 MCP 搜索未指定数量时使用。"},
    "request_timeout": {"type": "integer", "title": "请求超时（秒）", "minimum": 5, "maximum": 120,
                        "description": "每次 API 请求的最长等待时间。"},
    "read_attempts": {"type": "integer", "title": "读取尝试次数", "minimum": 1, "maximum": 5,
                      "description": "包含首次请求；登录和发布始终只提交一次。"},
    "login_timeout": {"type": "integer", "title": "登录页有效期（秒）", "minimum": 60, "maximum": 1800,
                      "description": "下次打开本地登录页时生效。"},
}
LOCK = threading.RLock()


def validate(values: object) -> dict:
    if not isinstance(values, dict):
        raise CliError("Settings must be an object.")
    for key, value in values.items():
        if key not in PROPERTIES:
            raise CliError(f"Unknown setting: {key}")
        field = PROPERTIES[key]
        if type(value) is not int or not field["minimum"] <= value <= field["maximum"]:
            raise CliError(f"{key} must be an integer from {field['minimum']} to {field['maximum']}.")
    return values


def read_settings() -> dict:
    with LOCK:
        try:
            stored = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return dict(DEFAULTS)
        except (OSError, ValueError) as error:
            raise CliError(f"Cannot read settings at {SETTINGS_FILE}: {error}") from error
        return {**DEFAULTS, **validate(stored)}


def update_settings(changes: object) -> dict:
    validate(changes)
    if not changes:
        raise CliError("Choose at least one setting to update.")
    with LOCK:
        values = {**read_settings(), **changes}
        SETTINGS_FILE.parent.mkdir(parents=True, exist_ok=True)
        temporary = SETTINGS_FILE.with_name(f"{SETTINGS_FILE.name}.{secrets.token_hex(6)}.tmp")
        try:
            temporary.write_text(json.dumps(values, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            temporary.replace(SETTINGS_FILE)
        finally:
            temporary.unlink(missing_ok=True)
        return values


def settings_result() -> dict:
    return {
        "schema": {"type": "object", "properties": PROPERTIES, "required": list(PROPERTIES)},
        "values": read_settings(),
        "layout": [
            {"kind": "group", "title": "搜索与连接", "items": [
                {"kind": "property", "property": key} for key in PROPERTIES
            ]},
            {"kind": "group", "title": "账号与诊断", "items": [
                {"kind": "tool", "tool": name} for name in ["wiki_login", "wiki_check", "wiki_logout"]
            ]},
        ],
    }
