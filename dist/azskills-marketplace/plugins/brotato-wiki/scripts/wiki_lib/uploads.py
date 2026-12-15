"""Read-only file lookups and the manual-upload checklist."""

from __future__ import annotations

from pathlib import Path

from .api_client import Api
from .errors import CliError

FILE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".ico", ".avif", ".bmp", ".tiff"}
CHECKLIST_HEADER = (
    "# 人工上传清单\n\n"
    "插件不会通过 API 上传文件。请在 Wiki 浏览器中打开\n"
    "https://brotato.wiki.spellsandguns.com/Special:Upload 逐个上传下列文件，\n"
    "上传后可用 `file-info` 核对文件名、sha1 与大小。\n\n"
    "| # | 本地文件 | 目标 File: 名 | 页面用途 | 来源/许可 | 备注 |\n"
    "| :--- | :--- | :--- | :--- | :--- | :--- |\n"
)


def file_info(api: Api, name: str) -> dict | None:
    page = api.query(titles=f"File:{name}", prop="imageinfo", iiprop="url|size|sha1|timestamp|user")["pages"][0]
    if page.get("missing"):
        return None
    info = (page.get("imageinfo") or [None])[0]
    return {"page": page, "info": info}


def checked_file(path: Path) -> Path:
    if not path.is_file():
        raise CliError(f"File not found: {path}")
    if path.suffix.lower() not in FILE_EXTENSIONS:
        raise CliError(f"Unsupported file type: {path.name}. Use one of {', '.join(sorted(FILE_EXTENSIONS))}.")
    return path


def checklist_row(index: int, path: Path, name: str | None, purpose: str, source: str,
                  note: str) -> str:
    cells = [path.name, name or path.name, purpose, source, note]
    escaped = [cell.replace("|", "\\|").replace("\n", " ") for cell in cells]
    return f"| {index} | " + " | ".join(escaped) + " |"


def build_upload_checklist(paths: list[Path], *, names: list[str] | None = None, purpose: str,
                           source: str, note: str) -> str:
    """Render the manual-upload checklist the plugin writes to docs/."""
    if not paths:
        raise CliError("plan-upload needs at least one local file.")
    if names is not None and len(names) != len(paths):
        raise CliError("--name can be repeated once per file, or omitted.")
    rows = [
        checklist_row(index, checked_file(path), names[index - 1] if names else None,
                      purpose, source, note)
        for index, path in enumerate(paths, 1)
    ]
    return CHECKLIST_HEADER + "\n".join(rows) + "\n"
