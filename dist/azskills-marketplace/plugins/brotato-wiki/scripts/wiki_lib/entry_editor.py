"""Focused edits for one existing entry in a shared data template."""

from __future__ import annotations

import difflib
import re

from .api_client import page_text, revision_of
from .errors import CliError

DATA_TEMPLATE = re.compile(
    r"^template:(?:character|item|weapon|enemy|boss|elite) data$", re.IGNORECASE
)
ENTRY_HEADER = re.compile(r"^\|([^|=]+?)\s*=")


def normalize_title(title: str) -> str:
    return re.sub(r"\s+", " ", title.replace("_", " ")).strip()


def top_level_lines(text: str) -> list[tuple[int, int, str]]:
    """Return every top-level ``|key =`` line, including the ``#default`` branch."""
    lines = text.splitlines(keepends=True)
    found: list[tuple[int, int, str]] = []
    offset = 0
    for line in lines:
        match = ENTRY_HEADER.match(line.rstrip("\r\n"))
        if match:
            found.append((offset, offset + len(line), match.group(1).strip()))
        offset += len(line)
    return found


def entry_lines(text: str) -> list[tuple[int, int, str]]:
    return [entry for entry in top_level_lines(text) if entry[2].casefold() != "#default"]


def entry_end(text: str, start: int) -> int:
    for offset, _, _ in top_level_lines(text):
        if offset > start:
            return offset
    return len(text)


def _validate_target(title: str, key: str) -> None:
    if not DATA_TEMPLATE.fullmatch(normalize_title(title)):
        raise CliError(
            "Entry editing is limited to Character, Item, Weapon, Enemy, Boss, and Elite Data templates."
        )
    if not key or key.strip() != key or key.casefold() == "#default" or any(char in key for char in "|=\r\n"):
        raise CliError("Entry key must be one exact key without pipes, equals signs, or line breaks.")


def get_entry(title: str, key: str, text: str) -> str:
    _validate_target(title, key)
    entries = entry_lines(text)
    matches = [index for index, (_, _, name) in enumerate(entries) if name.casefold() == key.casefold()]
    if len(matches) != 1:
        raise CliError(f"Expected one existing entry named {key!r}; found {len(matches)}.")
    start = entries[matches[0]][0]
    end = entry_end(text, start)
    return text[start:end]


def replace_entry(title: str, key: str, text: str, replacement: str) -> str:
    _validate_target(title, key)
    entries = entry_lines(text)
    matches = [index for index, (_, _, name) in enumerate(entries) if name.casefold() == key.casefold()]
    if len(matches) != 1:
        raise CliError(f"Expected one existing entry named {key!r}; found {len(matches)}.")
    replacement_entries = entry_lines(replacement)
    if len(replacement_entries) != 1 or replacement_entries[0][2].casefold() != key.casefold():
        raise CliError("Replacement must contain exactly one top-level entry with the requested key.")

    index = matches[0]
    start = entries[index][0]
    end = entry_end(text, start)
    if replacement and not replacement.endswith(("\n", "\r")):
        replacement += "\n"
    return text[:start] + replacement + text[end:]


def add_entry(title: str, key: str, text: str, entry: str) -> str:
    _validate_target(title, key)
    entries = entry_lines(text)
    if any(name.casefold() == key.casefold() for _, _, name in entries):
        raise CliError(f"Entry already exists: {key!r}.")
    added_entries = entry_lines(entry)
    if len(added_entries) != 1 or added_entries[0][2].casefold() != key.casefold():
        raise CliError("New entry must contain exactly one top-level entry with the requested key.")

    default_offset = next(
        (offset for offset, _, name in top_level_lines(text) if name.casefold() == "#default"), None
    )
    if default_offset is None:
        raise CliError("Could not find the data template's top-level #default branch; refusing to guess an insertion point.")
    if not entry.endswith(("\n", "\r")):
        entry += "\n"
    return text[:default_offset] + entry + text[default_offset:]


def revision_checked_page(api, title: str, base_revid: int) -> tuple[dict, str]:
    page = api.page(title)
    if page.get("missing"):
        raise CliError(f"Page does not exist: {title}")
    revid, _ = revision_of(page)
    if revid != base_revid:
        raise CliError(f"Revision moved: expected {base_revid}, live {revid}. Re-read and review this entry before continuing.")
    return page, page_text(page)


def unified_diff(title: str, base_revid: int, before: str, after: str) -> str:
    return "".join(difflib.unified_diff(
        before.splitlines(keepends=True), after.splitlines(keepends=True),
        fromfile=f"live:{title}@{base_revid}", tofile=f"entry-update:{title}",
    ))
