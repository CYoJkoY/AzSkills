"""Revision-safe structural edits for article sections and index rows."""

from __future__ import annotations

import re

from .errors import CliError

HEADING = re.compile(r"^(={2,6})\s*(.*?)\s*\1\s*$")
ROW = re.compile(r"^\s*\{\{TableRow(Item|Weapon|Character)\|([^{}|]+)\}\}\s*$", re.IGNORECASE)
INDEX_ROWS = {
    "item": ("Items", "TableRowItem"),
    "weapon": ("Weapons", "TableRowWeapon"),
    "character": ("Characters", "TableRowCharacter"),
}


def replace_section(text: str, section: str, replacement: str) -> str:
    wanted = section.strip()
    if not wanted or "\n" in wanted:
        raise CliError("Section must be one exact heading title.")
    lines = text.splitlines(keepends=True)
    headings: list[tuple[int, int, str, int]] = []
    offset = 0
    for line in lines:
        match = HEADING.match(line.rstrip("\r\n"))
        if match:
            headings.append((offset, len(match.group(1)), match.group(2).strip(), offset + len(line)))
        offset += len(line)
    matches = [index for index, (_, _, title, _) in enumerate(headings) if title.casefold() == wanted.casefold()]
    if len(matches) != 1:
        raise CliError(f"Expected one section named {wanted!r}; found {len(matches)}.")
    index = matches[0]
    start, level, _, body_start = headings[index]
    end = len(text)
    for next_start, next_level, _, _ in headings[index + 1:]:
        if next_level <= level:
            end = next_start
            break
    if replacement and not replacement.endswith(("\n", "\r")):
        replacement += "\n"
    return text[:body_start] + replacement + text[end:]


def insert_index_row(title: str, kind: str, name: str, anchor: str, text: str) -> str:
    normalized_kind = kind.casefold()
    expected = INDEX_ROWS.get(normalized_kind)
    if not expected or title.replace("_", " ").strip().casefold() != expected[0].casefold():
        raise CliError("Index insertion supports item/weapon/character rows on their matching index page only.")
    if not name or name.strip() != name or any(char in name for char in "|{}\r\n"):
        raise CliError("Entry name must be one plain page name.")
    if not anchor or anchor.strip() != anchor or any(char in anchor for char in "|{}\r\n"):
        raise CliError("Anchor must be one existing plain page name.")
    row_name = expected[1]
    lines = text.splitlines(keepends=True)
    rows: list[tuple[int, str, str]] = []
    offset = 0
    for line in lines:
        match = ROW.match(line.rstrip("\r\n"))
        if match and match.group(1).casefold() == normalized_kind:
            rows.append((offset, match.group(2).strip(), line))
        offset += len(line)
    if any(value.casefold() == name.casefold() for _, value, _ in rows):
        raise CliError(f"Index already contains {name!r}.")
    anchors = [position for position, value, _ in rows if value.casefold() == anchor.casefold()]
    if len(anchors) != 1:
        raise CliError(f"Expected one {row_name} anchor named {anchor!r}; found {len(anchors)}.")
    indent = re.match(r"^\s*", rows[next(i for i, row in enumerate(rows) if row[0] == anchors[0])][2]).group(0)
    insertion = f"{indent}{{{{{row_name}|{name}}}}}\n"
    return text[:anchors[0]] + insertion + text[anchors[0]:]
