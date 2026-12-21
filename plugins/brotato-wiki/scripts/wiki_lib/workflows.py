"""Page-family starter text and staged plans for common new entries."""

from __future__ import annotations

import re

from .errors import CliError
from .page_editor import INDEX_ROWS

PAGE_TYPES = {"item", "weapon", "character", "enemy", "elite", "boss"}
WIKI = "Brotato Wiki"


def _title(value: str) -> str:
    normalized = re.sub(r"\s+", " ", value.replace("_", " ")).strip()
    if not normalized or any(char in normalized for char in "|{}[]<>\r\n"):
        raise CliError("Page title must be one plain page name.")
    return normalized


def article_starter(kind: str, title: str) -> str:
    page_type = kind.casefold()
    name = _title(title)
    if page_type not in PAGE_TYPES:
        raise CliError(f"Unsupported page type {kind!r}; choose {', '.join(sorted(PAGE_TYPES))}.")
    if page_type == "item":
        return (
            f"<metadesc>{WIKI} Guide to {name}, Stats, Rarity, and Synergies</metadesc>\n"
            "{{Infobox Item|name={{PAGENAME}}}}\n{{Item}}<br>\n\n== Update History ==\n"
        )
    if page_type == "weapon":
        return (
            f"<metadesc>{WIKI} Guide to {name}, Stats, Damage, Effects, Set Bonuses</metadesc>\n"
            "{{Infobox Weapon\n|name={{PAGENAME}}\n}}\n"
            "{{Weapon|type=melee}}\n{{WeaponPageClassText}}\n\n== Update History ==\n"
        )
    if page_type == "character":
        return (
            f"<metadesc>{WIKI} Guide to {name} Character, Stats, How to Unlock, and Synergies</metadesc><br>"
            "{{Infobox_Character_Helper}}\n{{Character}}\n{{CharacterUnlockedBy}}\n{{CharacterUnlocks}}\n"
            "== Starting Weapons ==\n\n{{GenerateCharacterStartingWeaponsTable|name={{PAGENAME}}}}\n\n{{NavBoxCharacters}}\n"
        )
    if page_type == "enemy":
        return (
            f"<metadesc>{WIKI} Guide to {name}, Stats, Danger Level, and Rewards</metadesc>\n"
            "{{Infobox Enemy\n|name={{PAGENAME}}\n|stats={{Enemy Data|{{PAGENAME}}|stats}}\n"
            "|minimumdanger={{Enemy Data|{{PAGENAME}}|minimumdanger}}\n|reward={{Enemy Data|{{PAGENAME}}|reward}}\n}}\n"
        )
    data_template = "Elite Data" if page_type == "elite" else "Boss Data"
    infobox = "Infobox Elite" if page_type == "elite" else "Infobox Boss"
    return (
        f"<metadesc>{WIKI} Guide to {name}, Stats, and Rewards</metadesc>\n"
        "{{" + infobox + "\n"
        + "|name=" + name + "\n"
        + "|stats={{" + data_template + "|" + name + "|stats}}\n"
        + "|reward={{" + data_template + "|" + name + "|reward}}\n"
        + "}}\n"
    )


def new_entry_plan(kind: str, title: str, *, anchor: str | None = None) -> dict:
    page_type = kind.casefold()
    name = _title(title)
    if page_type not in INDEX_ROWS:
        raise CliError("Staged list workflow currently supports items, weapons, and characters.")
    index_page, row_template = INDEX_ROWS[page_type]
    steps = [
        {"operation": "create-page", "title": name, "page_type": page_type,
         "starter": article_starter(page_type, name)},
        {"operation": "add-data-entry", "title": f"Template:{page_type.title()} Data", "key": name},
        {"operation": "insert-index-row", "title": index_page, "row_template": row_template,
         "name": name, "anchor": _title(anchor) if anchor else None},
    ]
    return {
        "kind": page_type,
        "title": name,
        "steps": steps,
        "safety": "This is an advisory checklist only. The plugin cannot edit wiki pages; the user makes and reviews each change in the browser.",
        "note": "Collect the page image in a manual-upload checklist (plan-upload); the user uploads it in the wiki browser.",
    }
