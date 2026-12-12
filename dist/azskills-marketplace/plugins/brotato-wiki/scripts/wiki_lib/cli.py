"""CLI commands with revision-safe publication and read-only previews."""

from __future__ import annotations

import argparse
import difflib
import os
import sys
from pathlib import Path

from .api_client import Api, existing_page, page_text, revision_of
from .errors import ApiError, CliError
from .entry_editor import get_entry, replace_entry, revision_checked_page, unified_diff
from .login_page import open_login
from .session_store import delete_session
from .settings import read_settings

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
    can_edit = "edit" in rights
    print(f"edit right: {'yes' if can_edit else 'no'}")
    print(f"create-page right: {'yes' if 'createpage' in rights else 'no'}")
    if "blockid" in userinfo:
        print("publish check: unavailable; this account is blocked", file=sys.stderr)
        return 1
    if not can_edit:
        print("publish check: unavailable; this account lacks the edit right", file=sys.stderr)
        return 1
    print("publish check: ready; no wiki page was changed")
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


def entry_source(api: Api, title: str, key: str, replacement: str, base_revid: int) -> tuple[dict, str, str]:
    page, current = revision_checked_page(api, title, base_revid)
    updated = replace_entry(title, key, current, replacement)
    return page, current, updated


def read_entry(api: Api, title: str, key: str) -> str:
    page = existing_page(api, title)
    revid, _ = revision_of(page)
    return f"<!-- {page['title']} revid={revid} entry={key} -->\n" + get_entry(title, key, page_text(page))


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


def save_text(api: Api, title: str, draft: str, summary: str, base: int | None, force: bool = False) -> int:
    if not summary:
        raise CliError("Saving requires --summary describing what changed and why.")
    authenticated = False
    if api.has_saved_session is True:
        try:
            authenticated = not api.whoami().get("anon")
        except (CliError, ApiError):
            pass
    user = os.environ.get(USER_ENV)
    password = os.environ.get(PASSWORD_ENV)
    if not authenticated:
        if not user or not password:
            raise CliError(f"No valid saved session. Run `wiki.ps1 login` or set both {USER_ENV} and {PASSWORD_ENV}.")
        api.login(user, password)
    page = api.page(title)
    params: dict[str, object] = {
        "action": "edit", "title": title, "text": draft, "summary": summary,
        "bot": "1", "assert": "user", "maxlag": 5,
    }
    if page.get("missing"):
        if base and not force:
            raise CliError("Page no longer exists; re-fetch and review before recreating it.")
        params["createonly"] = "1"
    else:
        revid, timestamp = revision_of(page)
        if base is not None and revid != base and not force:
            raise CliError(
                f"Revision moved: draft base {base}, live {revid}. Re-fetch, re-apply, and review; "
                "use --force only after confirming the intent still holds."
            )
        params["basetimestamp"] = timestamp
        params["baserevid"] = revid
        params["nocreate"] = "1"
    params["token"] = api.csrf()
    result = api.request(params, post=True).get("edit", {})
    if result.get("result") != "Success":
        detail = f"{result.get('result', 'unknown')} {result.get('info', '')}".strip()
        raise CliError(f"save failed: {detail}")
    saved = api.page(result.get("title", title))
    saved_revision, _ = revision_of(saved)
    expected_revision = result.get("newrevid", result.get("oldrevid"))
    if not expected_revision or saved_revision != expected_revision or page_text(saved) != draft:
        raise CliError("Save returned success, but the re-read differs; inspect the live page before retrying.")
    print(f"saved {saved['title']} revid={saved_revision}")
    return saved_revision


def cmd_get_entry(args: argparse.Namespace) -> int:
    print(read_entry(Api(), require_title(args), require_key(args)))
    return 0


def cmd_preview_entry(args: argparse.Namespace) -> int:
    replacement = read_replacement(args)
    print(preview_entry(Api(), require_title(args), require_key(args), replacement, require_base(args)))
    return 0


def cmd_edit_entry(args: argparse.Namespace) -> int:
    title, key = require_title(args), require_key(args)
    base = require_base(args)
    summary = require_summary(args)
    replacement = read_replacement(args)
    api = Api()
    _, _, updated = entry_source(api, title, key, replacement, base)
    save_text(api, title, updated, summary, base)
    return 0


def require_key(args: argparse.Namespace) -> str:
    if not args.key:
        raise CliError("This command needs --key.")
    return args.key


def require_base(args: argparse.Namespace) -> int:
    if args.base is None:
        raise CliError("This command needs --base with the revision returned by get-entry.")
    return args.base


def require_summary(args: argparse.Namespace) -> str:
    if not args.summary:
        raise CliError("edit-entry requires --summary describing this one entry change.")
    return args.summary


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


def cmd_publish(args: argparse.Namespace) -> int:
    title = require_title(args)
    draft = read_draft(require_path(args))
    save_text(Api(), title, draft, require_summary(args), args.base, args.force)
    return 0


def cmd_login(_: argparse.Namespace) -> int:
    user, _ = open_login()
    if user:
        print(f"saved encrypted session for {user}")
    else:
        print("local preferences or saved session updated")
    return 0


def cmd_config(args: argparse.Namespace) -> int:
    print("config is deprecated; opening browser login instead. No passwords will be written to environment variables.", file=sys.stderr)
    return cmd_login(args)


def cmd_logout(_: argparse.Namespace) -> int:
    print("saved wiki session removed" if delete_session() else "no saved wiki session")
    return 0


COMMANDS = {
    "config": cmd_config, "login": cmd_login, "logout": cmd_logout, "info": cmd_info,
    "check": cmd_check, "search": cmd_search, "get": cmd_get, "history": cmd_history,
    "templates": cmd_templates, "download": cmd_download, "diff": cmd_diff,
    "preview": cmd_preview, "publish": cmd_publish,
    "get-entry": cmd_get_entry, "preview-entry": cmd_preview_entry, "edit-entry": cmd_edit_entry,
}


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="wiki", description="Brotato Wiki CLI over the MediaWiki API.")
    parser.add_argument("--command", required=True, choices=sorted(COMMANDS))
    parser.add_argument("--title")
    parser.add_argument("--path")
    parser.add_argument("--key")
    parser.add_argument("--text")
    parser.add_argument("--limit", type=int)
    parser.add_argument("--summary")
    parser.add_argument("--base", type=int)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args(argv)
    if args.limit is None:
        args.limit = read_settings()["search_limit"]
    if args.limit < 1:
        parser.error("--limit must be positive")
    return args


def main(argv: list[str]) -> int:
    try:
        args = parse_args(argv)
        return COMMANDS[args.command](args)
    except (CliError, ApiError, OSError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 2 if isinstance(error, CliError) else 1
