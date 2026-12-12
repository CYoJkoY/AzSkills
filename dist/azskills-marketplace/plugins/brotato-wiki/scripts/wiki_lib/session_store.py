"""Windows DPAPI encrypted persistence for MediaWiki cookies."""

from __future__ import annotations

import ctypes
import http.cookiejar
import json
import os
import secrets
import time
from pathlib import Path

from .errors import CliError

SESSION_FILE = Path(os.environ.get("APPDATA", Path.home() / "AppData" / "Roaming")) / "AzSkills" / "BrotatoWiki" / "session.bin"
SESSION_MAGIC = b"AZBW1"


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
