"""File uploads with same-name conflict strategies, chunking, and readback."""

from __future__ import annotations

import hashlib
import mimetypes
import re
from pathlib import Path

from .api_client import Api, page_text
from .errors import ApiError, CliError

CONFLICT_POLICIES = ("skip", "overwrite", "rename", "fail")
FILE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".ico", ".avif", ".bmp", ".tiff"}
DEFAULT_CHUNK = 4 * 1024 * 1024
MAX_RENAME_ATTEMPTS = 5
MEDIAWIKI_SHA1_LENGTH = 31
BASE36_DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz"
INVALID_NAME = re.compile(r'[#<>\[\]|:{}\r\n\t]')
DUPLICATE_WARNINGS = {"exists", "exists-normalized", "duplicate", "page-exists"}


def validate_name(name: str) -> str:
    cleaned = re.sub(r"[ \t]+", " ", name.replace("_", " ")).strip()
    if not cleaned or INVALID_NAME.search(cleaned):
        raise CliError(
            "File name must be one plain name without # < > [ ] | : { } tabs or line breaks."
        )
    if cleaned.startswith("."):
        raise CliError("File name cannot start with a dot.")
    if len(cleaned.encode("utf-8")) > 240:
        raise CliError("File name is too long.")
    return cleaned


def read_file(path: Path) -> bytes:
    if not path.is_file():
        raise CliError(f"File not found: {path}")
    content = path.read_bytes()
    if not content:
        raise CliError(f"File is empty: {path}")
    return content


def mediawiki_sha1(content: bytes) -> str:
    """Return the SHA-1 digest in the base-36 format used by MediaWiki."""
    value = int.from_bytes(hashlib.sha1(content).digest(), "big")
    digits = []
    while value:
        value, remainder = divmod(value, 36)
        digits.append(BASE36_DIGITS[remainder])
    return "".join(reversed(digits)).rjust(MEDIAWIKI_SHA1_LENGTH, "0")


def file_info(api: Api, name: str) -> dict | None:
    page = api.query(titles=f"File:{name}", prop="imageinfo", iiprop="url|size|sha1|timestamp|user")["pages"][0]
    if page.get("missing"):
        return None
    info = (page.get("imageinfo") or [None])[0]
    return {"page": page, "info": info}


def renamed_candidates(name: str):
    stem, suffix = Path(name).stem, Path(name).suffix
    yield f"{stem} (AzSkills){suffix}"
    index = 2
    while True:
        yield f"{stem} (AzSkills {index}){suffix}"
        index += 1


def next_free_name(api: Api, name: str) -> str:
    for candidate in renamed_candidates(name):
        if file_info(api, candidate) is None:
            return candidate
    raise AssertionError("unreachable")


def resolve_name(api: Api, name: str, policy: str) -> tuple[str, dict | None]:
    """Return the name to use and the existing file info, if any."""
    if policy not in CONFLICT_POLICIES:
        raise CliError(f"Unknown conflict policy {policy!r}; choose {', '.join(CONFLICT_POLICIES)}.")
    existing = file_info(api, name)
    if existing is None:
        return name, None
    if policy in {"skip", "overwrite"}:
        return name, existing
    if policy == "fail":
        raise CliError(f"File already exists: File:{name}. Choose --conflict skip, overwrite, or rename.")
    return next_free_name(api, name), None


def upload_limit(api: Api) -> int | None:
    try:
        value = api.siteinfo().get("maxuploadsize")
    except (CliError, ApiError):
        return None
    return value if isinstance(value, int) and value > 0 else None


def _upload_chunk(api: Api, content: bytes, name: str, offset: int, chunk: bytes,
                  token: str, file_key: str | None) -> dict:
    params: dict[str, object] = {
        "action": "upload", "stash": "1", "filename": name, "offset": offset,
        "token": token, "filesize": len(content),
    }
    if file_key:
        params["filekey"] = file_key
    return api.request_multipart(
        params, {"chunk": (name, chunk, "application/octet-stream")}
    ).get("upload", {})


def _stash_content(api: Api, name: str, content: bytes, token: str, chunk_size: int) -> tuple[str | None, dict]:
    """Upload every chunk. Return the file key and the last API response."""
    file_key = None
    offset = 0
    while offset < len(content):
        chunk = content[offset:offset + chunk_size]
        staged = _upload_chunk(api, content, name, offset, chunk, token, file_key)
        file_key = staged.get("filekey", file_key)
        if staged.get("result") == "Continue":
            offset += len(chunk)
            continue
        return file_key, staged
    return file_key, {}


def _attempt_upload(api: Api, target: str, content: bytes, token: str, *,
                    existing: dict | None, summary: str | None, chunk_size: int,
                    ignore_warnings: bool) -> dict:
    mime = mimetypes.guess_type(target)[0] or "application/octet-stream"
    ignore = "1" if existing or ignore_warnings else "0"
    if len(content) <= chunk_size:
        return api.request_multipart(
            {"action": "upload", "filename": target, "token": token,
             "ignorewarnings": ignore, "comment": summary or ""},
            {"file": (target, content, mime)},
        ).get("upload", {})
    file_key, last = _stash_content(api, target, content, token, chunk_size)
    if last.get("result") == "Success":
        return last
    if not file_key:
        return last
    return api.request(
        {"action": "upload", "filename": target, "token": token, "filekey": file_key,
         "ignorewarnings": ignore, "comment": summary or ""},
        post=True,
    ).get("upload", {})


def warning_details(result: dict) -> list[str]:
    warnings = result.get("warnings") or {}
    details = []
    for code, warning in warnings.items():
        message = warning.get("message") if isinstance(warning, dict) else None
        details.append(f"{code}: {message}" if message else code)
    return details


def is_duplicate_warning(result: dict) -> bool:
    return bool(DUPLICATE_WARNINGS & set((result.get("warnings") or {}).keys()))


def _retry_ignoring_warnings(api: Api, target: str, token: str, result: dict,
                            summary: str | None) -> dict:
    file_key = result.get("filekey")
    if not file_key:
        raise CliError(
            f"Upload of File:{target} returned a warning without a resumable key: "
            f"{'; '.join(warning_details(result)) or result.get('result')}"
        )
    return api.request(
        {"action": "upload", "filename": target, "token": token, "filekey": file_key,
         "ignorewarnings": "1", "comment": summary or ""},
        post=True,
    ).get("upload", {})


def upload_file(api: Api, path: Path, name: str | None, *, conflict: str = "fail",
                summary: str | None = None, text: str | None = None,
                chunk_size: int = DEFAULT_CHUNK, max_upload: int | None = None,
                ignore_warnings: bool = False) -> dict:
    content = read_file(path)
    limit = max_upload if max_upload is not None else upload_limit(api)
    if limit is not None and len(content) > limit:
        raise CliError(
            f"File is {len(content)} bytes, over this wiki's {limit}-byte upload limit."
        )
    target = validate_name(name or path.name)
    target, existing = resolve_name(api, target, conflict)
    if existing is not None and conflict == "skip":
        return {"name": target, "status": "skipped", "existing": existing["info"]}
    if existing is not None and conflict == "overwrite" and not summary:
        raise CliError("Overwriting an existing file requires --summary describing the replacement.")
    if existing is not None and conflict == "overwrite" and not ignore_warnings:
        raise CliError(
            f"File:{target} exists. Re-run with --ignore-warnings to confirm the replacement."
        )

    token = api.csrf()
    renames = 0
    while True:
        result = _attempt_upload(
            api, target, content, token, existing=existing, summary=summary,
            chunk_size=chunk_size, ignore_warnings=ignore_warnings,
        )
        if result.get("result") == "Success":
            break
        if result.get("result") != "Warning":
            validate_result(result, target)
        duplicate = is_duplicate_warning(result)
        if duplicate and conflict == "skip":
            current = file_info(api, target)
            return {"name": target, "status": "skipped", "existing": (current or {}).get("info")}
        if duplicate and conflict == "rename" and renames < MAX_RENAME_ATTEMPTS:
            target = next_free_name(api, target)
            existing = None
            renames += 1
            continue
        if ignore_warnings:
            result = _retry_ignoring_warnings(api, target, token, result, summary)
            if result.get("result") == "Success":
                break
        hints = []
        if duplicate:
            hints.append("use --conflict rename to upload under a free name")
            hints.append("use --conflict skip to keep the existing file")
            if summary:
                hints.append("use --ignore-warnings to replace it after reviewing")
            else:
                hints.append("add --summary and --ignore-warnings to replace it")
        raise CliError(
            f"Upload of File:{target} stopped: {'; '.join(warning_details(result)) or result.get('result', 'unknown')}."
            + (f" {', '.join(hints)}." if hints else "")
        )

    verification = verify_upload(api, target, mediawiki_sha1(content), len(content))
    if text is not None:
        update_description(api, target, text, summary or f"Update File:{target}")
    return {"name": target, "status": "uploaded", "result": result, "verified": verification,
            "replaced": existing is not None, "renamed": renames > 0}


def validate_result(result: dict, name: str) -> None:
    if result.get("result") != "Success":
        detail = f"{result.get('result', 'unknown')} {result.get('info', '')}".strip()
        raise CliError(f"Upload of File:{name} failed: {detail}")


def verify_upload(api: Api, name: str, sha1: str, size: int) -> dict:
    current = file_info(api, name)
    if current is None or not current["info"]:
        raise CliError(f"Upload reported success, but File:{name} is missing on re-read.")
    info = current["info"]
    if info.get("sha1") != sha1 or info.get("size") != size:
        raise CliError(
            f"Upload reported success, but File:{name} differs on re-read "
            f"(sha1 {info.get('sha1')} size {info.get('size')}). Inspect the file page before retrying."
        )
    return {"sha1": info["sha1"], "size": info["size"], "url": info.get("url")}


def update_description(api: Api, name: str, text: str, summary: str) -> None:
    title = f"File:{name}"
    token = api.csrf()
    result = api.request(
        {"action": "edit", "title": title, "text": text, "summary": summary,
         "bot": "1", "assert": "user", "maxlag": 5, "token": token},
        post=True,
    ).get("edit", {})
    if result.get("result") != "Success":
        raise CliError(f"Description update for {title} failed: {result.get('result', 'unknown')}")
    saved = api.page(title)
    if page_text(saved) != text:
        raise CliError(f"Description update for {title} returned success, but the re-read differs.")


def upload_many(api: Api, paths: list[Path], *, conflict: str, summary: str | None,
                chunk_size: int = DEFAULT_CHUNK, max_upload: int | None = None,
                names: list[str] | None = None, ignore_warnings: bool = False) -> list[dict]:
    if not paths:
        raise CliError("Upload needs at least one file path.")
    if names is not None and len(names) != len(paths):
        raise CliError("--name can be repeated once per file in --files, or omitted.")
    report: list[dict] = []
    for index, path in enumerate(paths):
        try:
            report.append(upload_file(
                api, path, names[index] if names else None, conflict=conflict,
                summary=summary, chunk_size=chunk_size, max_upload=max_upload,
                ignore_warnings=ignore_warnings,
            ))
        except (CliError, ApiError) as error:
            report.append({"name": path.name, "status": "error", "error": str(error)})
    return report
