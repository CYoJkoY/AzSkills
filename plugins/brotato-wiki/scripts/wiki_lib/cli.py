"""Read-only CLI commands with revision-safe previews and planning."""

from __future__ import annotations

import argparse
import difflib
import os
import sys
from pathlib import Path

from .api_client import Api, existing_page, page_text, revision_of
from .errors import ApiError, CliError
from .entry_editor import add_entry, get_entry, replace_entry, revision_checked_page, unified_diff
from .login_page import open_login
from .page_editor import insert_index_row, replace_section
from .session_store import delete_session
from .settings import read_settings
from .uploads import build_upload_checklist, file_info
from .workflows import new_entry_plan

USER_ENV = "BROTATO_WIKI_USER"
PASSWORD_ENV = "BROTATO_WIKI_PASSWORD"


def require_title(args: argparse.Namespace) -> str:
    if not args.title:
        raise CliError("This command needs --title.")
    return args.title


def require_path(args: argparse.Namespace) -> Path:
    if not args.path:
        raise CliError("This command needs --path.")
    return Path(args.path)


def read_draft(path: Path) -> str:
    if not path.is_file():
        raise CliError(f"Draft not found: {path}")
    return path.read_text(encoding="utf-8-sig")


def read_replacement(args: argparse.Namespace) -> str:
    if args.text is not None:
        return args.text
    return read_draft(require_path(args))


def read_note(args: argparse.Namespace) -> str:
    """Optional checklist note from --note or a separate --description-path file."""
    if args.note is not None:
        return args.note
    if args.description_path:
        return read_draft(Path(args.description_path))
    return ""


def cmd_info(_: argparse.Namespace) -> int:
    info = Api().siteinfo()
    print(f"site: {info['sitename']}")
    print(f"generator: {info['generator']}")
    print(f"lang: {info['lang']}  server: {info['server']}")
    return 0


def cmd_check(_: argparse.Namespace) -> int:
    print(f"python: {sys.version.split()[0]}")
    print("transport: standard-library MediaWiki API client")
    api = Api()
    try:
        info = api.siteinfo()
    except (CliError, ApiError) as error:
        print(f"wiki api: unavailable ({error})", file=sys.stderr)
        return 1
    print(f"wiki api: reachable ({info['sitename']}; {info['generator']})")
    userinfo = None
    if api.has_saved_session is True:
        try:
            userinfo = api.whoami()
        except (CliError, ApiError):
            pass
    user = os.environ.get(USER_ENV)
    password = os.environ.get(PASSWORD_ENV)
    if not userinfo and (not user or not password):
        print("credentials: incomplete; run `wiki.ps1 login` to save a session", file=sys.stderr)
        return 2
    if not userinfo:
        try:
            api.login(user, password)
            userinfo = api.whoami()
        except (CliError, ApiError) as error:
            print(f"login: failed ({error})", file=sys.stderr)
            return 1
    if userinfo.get("anon") or not userinfo.get("name"):
        print("login: failed (the API did not confirm an authenticated session)", file=sys.stderr)
        return 1
    print(f"login: successful as {userinfo['name']}" + (" (saved session)" if api.has_saved_session is True else ""))
    rights = set(userinfo.get("rights", []))
    print(f"wiki edit right (informational): {'yes' if 'edit' in rights else 'no'}")
    if "blockid" in userinfo:
        print("publish check: unavailable; this account is blocked", file=sys.stderr)
        return 1
    print("read-only check: ready; no wiki page was changed")
    return 0


def cmd_search(args: argparse.Namespace) -> int:
    found = Api().entries(
        {"list": "search", "srsearch": require_title(args), "srlimit": min(args.limit, 500)},
        key="search", limit=args.limit,
    )
    for item in found:
        print(item["title"])
    if not found:
        print("No pages matched.", file=sys.stderr)
    return 0


def cmd_get(args: argparse.Namespace) -> int:
    page = existing_page(Api(), require_title(args))
    revid, timestamp = revision_of(page)
    print(f"<!-- {page['title']} revid={revid} timestamp={timestamp} -->")
    print(page_text(page))
    return 0


def read_entry(api: Api, title: str, key: str) -> str:
    page = existing_page(api, title)
    revid, _ = revision_of(page)
    return f"<!-- {page['title']} revid={revid} entry={key} -->\n" + get_entry(title, key, page_text(page))


def entry_source(api: Api, title: str, key: str, replacement: str, base_revid: int) -> tuple[dict, str, str]:
    page, current = revision_checked_page(api, title, base_revid)
    updated = replace_entry(title, key, current, replacement)
    return page, current, updated


def preview_entry(api: Api, title: str, key: str, replacement: str, base_revid: int) -> str:
    page, current, updated = entry_source(api, title, key, replacement, base_revid)
    revid, _ = revision_of(page)
    diff = unified_diff(page["title"], revid, current, updated)
    parsed = api.request({
        "action": "parse", "text": updated, "title": page["title"],
        "contentmodel": "wikitext", "prop": "text|categories", "disablelimitreport": "1",
    })
    result = parsed.get("parse", {}).get("text", "")
    rendered = result if isinstance(result, str) else result.get("*", "")
    warnings = []
    for module, warning in parsed.get("warnings", {}).items():
        message = warning.get("warnings", warning.get("*", module)) if isinstance(warning, dict) else warning
        warnings.append(f"warning: {message}")
    return "\n".join([diff.rstrip(), *warnings, rendered]).strip()


def cmd_get_entry(args: argparse.Namespace) -> int:
    print(read_entry(Api(), require_title(args), require_key(args)))
    return 0


def cmd_preview_entry(args: argparse.Namespace) -> int:
    replacement = read_replacement(args)
    print(preview_entry(Api(), require_title(args), require_key(args), replacement, require_base(args)))
    return 0


def cmd_preview_add_entry(args: argparse.Namespace) -> int:
    title, key = require_title(args), require_key(args)
    page, current = revision_checked_page(Api(), title, require_base(args))
    updated = add_entry(title, key, current, read_replacement(args))
    revid, _ = revision_of(page)
    print(unified_diff(page["title"], revid, current, updated))
    return 0


def cmd_preview_section(args: argparse.Namespace) -> int:
    title, section = require_title(args), require_section(args)
    api = Api()
    page = existing_page(api, title)
    current = page_text(page)
    updated = replace_section(current, section, read_replacement(args))
    revid, _ = revision_of(page)
    diff = unified_diff(page["title"], revid, current, updated)
    parsed = api.request({"action": "parse", "text": updated, "title": page["title"],
                          "contentmodel": "wikitext", "prop": "text|categories", "disablelimitreport": "1"})
    rendered = parsed.get("parse", {}).get("text", "")
    print(diff + (rendered if isinstance(rendered, str) else rendered.get("*", "")))
    return 0


def require_section(args: argparse.Namespace) -> str:
    if not args.section:
        raise CliError("This command needs --section with an exact heading title.")
    return args.section


def cmd_plan_entry(args: argparse.Namespace) -> int:
    import json
    print(json.dumps(new_entry_plan(args.kind, require_title(args), anchor=args.anchor), ensure_ascii=False, indent=2))
    return 0


def row_source(api: Api, title: str, kind: str, key: str, anchor: str, base_revid: int) -> tuple[dict, str, str]:
    page, current = revision_checked_page(api, title, base_revid)
    return page, current, insert_index_row(title, kind, key, anchor, current)


def cmd_preview_row(args: argparse.Namespace) -> int:
    page, current, updated = row_source(Api(), require_title(args), args.kind, require_key(args), args.anchor, require_base(args))
    revid, _ = revision_of(page)
    print(unified_diff(page["title"], revid, current, updated))
    return 0


def require_files(args: argparse.Namespace) -> list[Path]:
    values = args.files or ([args.path] if args.path else [])
    if not values:
        raise CliError("This command needs --path or --files with at least one local file.")
    return [Path(value) for value in values]


def single_name(args: argparse.Namespace) -> str | None:
    if not args.name:
        return None
    if len(args.name) != 1:
        raise CliError("--name takes exactly one name here.")
    return args.name[0]


def cmd_file_info(args: argparse.Namespace) -> int:
    name = single_name(args) or args.key or Path(require_title(args)).name
    current = file_info(Api(), name)
    if current is None or not current["info"]:
        print(f"File:{name} does not exist.")
        return 0
    info = current["info"]
    print(f"File:{name}")
    print(f"size={info['size']} sha1={info['sha1']} user={info.get('user', '')} timestamp={info.get('timestamp', '')}")
    print(info.get("url", ""))
    return 0


def cmd_plan_upload(args: argparse.Namespace) -> int:
    paths = require_files(args)
    checklist = build_upload_checklist(
        paths, names=args.name, purpose=args.purpose or "",
        source=args.source or "", note=read_note(args),
    )
    target = Path(args.output)
    if "docs" not in [part.casefold() for part in target.resolve().parts[:-1]]:
        raise CliError("--output must point inside a docs/ directory, for example docs/manual-upload.md.")
    if target.exists() and not args.force:
        raise CliError(f"{target} exists; pass --force to replace it.")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(checklist, encoding="utf-8")
    print(f"wrote {target} with {len(paths)} file(s); the human uploads them in the wiki browser.")
    return 0


def require_key(args: argparse.Namespace) -> str:
    if not args.key:
        raise CliError("This command needs --key.")
    return args.key


def require_base(args: argparse.Namespace) -> int:
    if args.base is None:
        raise CliError("This command needs --base with the revision returned by get-entry.")
    return args.base


def cmd_history(args: argparse.Namespace) -> int:
    revisions = Api().entries(
        {"titles": require_title(args), "prop": "revisions", "rvprop": "ids|timestamp|user|comment", "rvlimit": min(args.limit, 500)},
        key="revisions", page_property=True, limit=args.limit,
    )
    for revision in revisions:
        print(f"{revision['revid']}\t{revision['timestamp']}\t{revision.get('user', '')}\t{revision.get('comment', '')}")
    return 0


def cmd_templates(args: argparse.Namespace) -> int:
    templates = Api().entries(
        {"titles": require_title(args), "prop": "templates", "tllimit": "max"},
        key="templates", page_property=True,
    )
    for name in sorted({template["title"] for template in templates}):
        print(name)
    return 0


def cmd_download(args: argparse.Namespace) -> int:
    page = existing_page(Api(), require_title(args))
    revid, timestamp = revision_of(page)
    target = require_path(args)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(page_text(page), encoding="utf-8", newline="\n")
    print(f"Saved {page['title']} revid={revid} timestamp={timestamp} -> {target}")
    return 0


def cmd_diff(args: argparse.Namespace) -> int:
    page = existing_page(Api(), require_title(args))
    draft = read_draft(require_path(args))
    diff = difflib.unified_diff(
        page_text(page).splitlines(keepends=True), draft.splitlines(keepends=True),
        fromfile=f"live:{page['title']}@{page['revisions'][0]['revid']}", tofile="draft",
    )
    print("".join(diff))
    return 0


def cmd_preview(args: argparse.Namespace) -> int:
    response = Api().request(
        {"action": "parse", "text": read_draft(require_path(args)), "title": require_title(args),
         "contentmodel": "wikitext", "prop": "text|categories", "disablelimitreport": "1"},
        post=True,
    )
    for module, warning in response.get("warnings", {}).items():
        warning_text = warning.get("warnings", warning.get("*", module)) if isinstance(warning, dict) else warning
        print(f"warning: {warning_text}", file=sys.stderr)
    text = response["parse"].get("text", "")
    print(text if isinstance(text, str) else text.get("*", ""))
    return 0


def cmd_login(_: argparse.Namespace) -> int:
    user, _ = open_login()
    if user:
        print(f"saved encrypted session for {user}")
    else:
        print("local preferences or saved session updated")
    return 0


def cmd_logout(_: argparse.Namespace) -> int:
    print("saved wiki session removed" if delete_session() else "no saved wiki session")
    return 0


COMMANDS = {
    "login": cmd_login, "logout": cmd_logout, "info": cmd_info,
    "check": cmd_check, "search": cmd_search, "get": cmd_get, "history": cmd_history,
    "templates": cmd_templates, "download": cmd_download, "diff": cmd_diff,
    "preview": cmd_preview,
    "get-entry": cmd_get_entry, "preview-entry": cmd_preview_entry,
    "preview-add-entry": cmd_preview_add_entry,
    "preview-section": cmd_preview_section,
    "plan-entry": cmd_plan_entry, "preview-row": cmd_preview_row,
    "file-info": cmd_file_info, "plan-upload": cmd_plan_upload,
}


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="wiki", description="Brotato Wiki CLI over the MediaWiki API.")
    parser.add_argument("--command", required=True, choices=sorted(COMMANDS))
    parser.add_argument("--title")
    parser.add_argument("--path")
    parser.add_argument("--key")
    parser.add_argument("--files", nargs="+")
    parser.add_argument("--name", nargs="+")
    parser.add_argument("--description-path")
    parser.add_argument("--source")
    parser.add_argument("--purpose")
    parser.add_argument("--output")
    parser.add_argument("--note")
    parser.add_argument("--section")
    parser.add_argument("--anchor")
    parser.add_argument("--kind", choices=["item", "weapon", "character", "enemy", "elite", "boss"], default="item")
    parser.add_argument("--text")
    parser.add_argument("--limit", type=int)
    parser.add_argument("--base", type=int)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args(argv)
    if args.limit is None:
        args.limit = read_settings()["search_limit"]
    if args.limit < 1:
        parser.error("--limit must be positive")
    if args.command == "plan-upload" and not args.output:
        parser.error("plan-upload needs --output with the checklist path under docs/")
    return args


def main(argv: list[str]) -> int:
    try:
        args = parse_args(argv)
        return COMMANDS[args.command](args)
    except (CliError, ApiError, OSError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 2 if isinstance(error, CliError) else 1
