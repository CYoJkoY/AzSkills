#!/usr/bin/env python3
"""Brotato Wiki CLI backed by the installed Pywikibot package.

Reads, drafts, diffs, and previews are read-only. ``publish`` re-fetches the
page, refuses a moved revision unless ``--force`` is given, and saves through
Pywikibot's edit API with the fetched base timestamp.
"""

from __future__ import annotations

import argparse
import difflib
import os
import sys
import tempfile
from pathlib import Path

import pywikibot
from pywikibot import pagegenerators
from pywikibot.exceptions import Error as PywikibotError

SITE_URL = "https://brotato.wiki.spellsandguns.com/api.php"
USER_ENV = "BROTATO_WIKI_USER"
PASSWORD_ENV = "BROTATO_WIKI_PASSWORD"
USER_AGENT = "AzSkills-brotato-wiki/1.0 (https://github.com/CYoJkoY/AzSkills)"

# Keep Pywikibot's API cache and throttle file in the user's temp directory so
# they never pollute the plugin tree or the caller's working directory.
pywikibot.config.base_dir = Path(tempfile.gettempdir()) / "azskills-brotato-wiki"


class CliError(Exception):
    """A user-facing failure that should exit non-zero without a traceback."""


def site() -> pywikibot.site.APISite:
    pywikibot.config.user_agent_format = USER_AGENT
    return pywikibot.Site(url=SITE_URL)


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


def revision_of(page: pywikibot.Page) -> tuple[int, str]:
    return page.latest_revision_id, page.latest_revision.timestamp.isoformat()


def cmd_info(_: argparse.Namespace) -> int:
    current = site()
    info = current.siteinfo
    print(f"site: {info['sitename']}")
    print(f"generator: {info['generator']}")
    print(f"lang: {info['lang']}  server: {info['server']}")
    return 0


def cmd_check(_: argparse.Namespace) -> int:
    sys.stdout.reconfigure(line_buffering=True)
    sys.stderr.reconfigure(line_buffering=True)
    print(f"python: {sys.version.split()[0]}")
    print(f"pywikibot: {pywikibot.__version__}")

    current = site()
    try:
        info = current.siteinfo
    except PywikibotError as error:
        print(f"wiki api: unavailable ({error})", file=sys.stderr)
        return 1
    print(f"wiki api: reachable ({info['sitename']}; {info['generator']})")

    user = os.environ.get(USER_ENV)
    password = os.environ.get(PASSWORD_ENV)
    if not user or not password:
        print(f"credentials: incomplete; set both {USER_ENV} and {PASSWORD_ENV}", file=sys.stderr)
        return 2

    try:
        login(current)
        userinfo = current.userinfo
    except PywikibotError as error:
        print(f"login: failed ({error})", file=sys.stderr)
        return 1

    if not current.logged_in():
        print("login: failed (the API did not confirm an authenticated session)", file=sys.stderr)
        return 1

    print(f"login: successful as {userinfo['name']}")
    rights = set(userinfo.get("rights", []))
    can_edit = "edit" in rights
    print(f"edit right: {'yes' if can_edit else 'no'}")
    print(f"create-page right: {'yes' if 'createpage' in rights else 'no'}")
    if not can_edit:
        print("publish check: unavailable; this account lacks the edit right", file=sys.stderr)
        return 1

    print("publish check: ready; no wiki page was changed")
    return 0


def cmd_search(args: argparse.Namespace) -> int:
    if not args.title:
        raise CliError("search needs a query as the title argument.")
    current = site()
    found = 0
    for page in pagegenerators.SearchPageGenerator(args.title, total=args.limit, site=current):
        print(page.title())
        found += 1
    if found == 0:
        print("No pages matched.", file=sys.stderr)
    return 0


def cmd_get(args: argparse.Namespace) -> int:
    page = pywikibot.Page(site(), require_title(args))
    if not page.exists():
        raise CliError(f"Page does not exist: {page.title()}")
    revid, timestamp = revision_of(page)
    print(f"<!-- {page.title()} revid={revid} timestamp={timestamp} -->")
    print(page.text)
    return 0


def cmd_history(args: argparse.Namespace) -> int:
    page = pywikibot.Page(site(), require_title(args))
    if not page.exists():
        raise CliError(f"Page does not exist: {page.title()}")
    for revision in page.revisions(reverse=False, total=args.limit):
        stamp = revision.timestamp.isoformat()
        user = revision.user
        comment = revision.comment or ""
        print(f"{revision.revid}\t{stamp}\t{user}\t{comment}")
    return 0


def cmd_templates(args: argparse.Namespace) -> int:
    page = pywikibot.Page(site(), require_title(args))
    if not page.exists():
        raise CliError(f"Page does not exist: {page.title()}")
    for name in sorted({tpl.title() for tpl in page.templates()}):
        print(name)
    return 0


def cmd_download(args: argparse.Namespace) -> int:
    page = pywikibot.Page(site(), require_title(args))
    if not page.exists():
        raise CliError(f"Page does not exist: {page.title()}")
    revid, timestamp = revision_of(page)
    target = require_path(args)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(page.text, encoding="utf-8", newline="\n")
    print(f"Saved {page.title()} revid={revid} timestamp={timestamp} -> {target}")
    return 0


def cmd_diff(args: argparse.Namespace) -> int:
    page = pywikibot.Page(site(), require_title(args))
    if not page.exists():
        raise CliError(f"Page does not exist: {page.title()}")
    draft = read_draft(require_path(args))
    diff = difflib.unified_diff(
        page.text.splitlines(keepends=True),
        draft.splitlines(keepends=True),
        fromfile=f"live:{page.title()}@{page.latest_revision_id}",
        tofile="draft",
    )
    print("".join(diff))
    return 0


def cmd_preview(args: argparse.Namespace) -> int:
    page = pywikibot.Page(site(), require_title(args))
    draft = read_draft(require_path(args))
    response = page.site.simple_request(
        action="parse",
        text=draft,
        title=page.title(),
        contentmodel="wikitext",
        prop="text|categories",
        disablelimitreport=True,
    ).submit()
    parsed = response.get("parse", {})
    for warning in parsed.get("warnings", {}) or {}:
        print(f"warning: {warning}", file=sys.stderr)
    text = parsed.get("text", "")
    print(text.get("*", "") if isinstance(text, dict) else text)
    return 0


def login(current: pywikibot.site.APISite) -> None:
    user = os.environ.get(USER_ENV)
    password = os.environ.get(PASSWORD_ENV)
    if not user or not password:
        raise CliError(f"Set {USER_ENV} and {PASSWORD_ENV} to a bot password before publishing.")
    manager = pywikibot.login.ClientLoginManager(password=password, site=current, user=user)
    if not manager.login():
        raise CliError("Login failed; check the bot password and its rights.")


def cmd_publish(args: argparse.Namespace) -> int:
    if not args.summary:
        raise CliError("publish requires --summary describing what changed and why.")
    current = site()
    login(current)
    page = pywikibot.Page(current, require_title(args))
    draft = read_draft(require_path(args))
    base = int(args.base) if args.base else None

    if page.exists():
        revid, timestamp = revision_of(page)
        if base is not None and revid != base and not args.force:
            raise CliError(
                f"Revision moved: draft base {base}, live {revid}. Re-fetch, re-apply, and review; "
                "use --force only after confirming the intent still holds."
            )
        page.text = draft
    else:
        page.text = draft

    page.save(summary=args.summary, minor=False, bot=True)
    saved = pywikibot.Page(current, page.title())
    print(f"saved {saved.title()} revid={saved.latest_revision_id}")
    return 0


COMMANDS = {
    "info": cmd_info,
    "check": cmd_check,
    "search": cmd_search,
    "get": cmd_get,
    "history": cmd_history,
    "templates": cmd_templates,
    "download": cmd_download,
    "diff": cmd_diff,
    "preview": cmd_preview,
    "publish": cmd_publish,
}


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="wiki", description="Brotato Wiki CLI via Pywikibot.")
    parser.add_argument("--command", required=True, choices=sorted(COMMANDS))
    parser.add_argument("--title")
    parser.add_argument("--path")
    parser.add_argument("--limit", type=int, default=10)
    parser.add_argument("--summary")
    parser.add_argument("--base")
    parser.add_argument("--force", action="store_true")
    return parser.parse_args(argv)


def main(argv: list[str]) -> int:
    args = parse_args(argv)
    try:
        return COMMANDS[args.command](args)
    except CliError as error:
        print(f"error: {error}", file=sys.stderr)
        return 2
    except PywikibotError as error:
        print(f"pywikibot error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
