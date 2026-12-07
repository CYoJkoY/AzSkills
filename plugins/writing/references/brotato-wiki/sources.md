# Brotato Wiki sources and verification

## Starting points

- [Community wiki](https://brotato.wiki.spellsandguns.com/Brotato_Wiki)
- [Wiki editing guide](https://brotato.wiki.spellsandguns.com/Wiki_Editing)
- [Contributor guide](https://brotato.wiki.spellsandguns.com/Brotato_Wiki:Become_a_contributor)
- [Updates index](https://brotato.wiki.spellsandguns.com/Updates)
- [Official Steam page](https://store.steampowered.com/app/1942280/Brotato/)
- [Developer's Brotato page](https://blobfishgames.com/press/brotato/)

The wiki is community-maintained. Developer announcements are the primary
source for announced changes; current wiki data and templates establish local
editing conventions. When a claim depends on implementation, consult a
permitted versioned game/mod source or a reproducible observation rather than
promoting an unsourced strategy assertion into a mechanic.

## Read raw source

Use a page's edit/view-source action or the MediaWiki API at
`https://brotato.wiki.spellsandguns.com/api.php`. For example, query a known
title with these parameters, URL-encoding title values:

```text
action=query
prop=revisions
titles=Wiki_Editing
rvprop=ids|timestamp|content
rvslots=main
format=json
formatversion=2
```

Read `query.pages[].revisions[].slots.main.content` and retain its revision ID
and timestamp. Handle missing pages, redirects, network failures, and truncated
source explicitly. A failed request is not evidence that a page or template
does not exist. For an existing article, inspect the exact title and transcluded
templates rather than substituting a search snippet.

For a read-only rendering check, the API's `action=parse` can accept the proposed
`text`, `title`, `contentmodel=wikitext`, `prop=text`, and `format=json`. Use a
request method appropriate to the source length and a permitted network tool.
This evaluates source without publishing; an unavailable API does not justify
claiming that preview passed. Parsing shared templates in isolation also does
not prove their consumers still render, so check affected examples separately.

## Evidence to retain

Record the page URL/title and revision for the starting text, the source and
version supporting each factual change, the affected shared-data pages, and
the checks actually performed. Link to permanent revisions when useful, using
the revision returned by the wiki rather than a guessed ID.

Do not hard-code a remembered current game release into the workflow. Verify
the requested platform/version and DLC or mod compatibility at use time. When
two sources disagree, compare their dates, versions, and scope before choosing;
if that does not resolve it, preserve the uncertainty in the handoff.

For translation, compare source and target for numbers, signs, units, links,
template parameters, and omissions. For a prose-only edit, preserve the factual
content and avoid introducing claims that would require new research.
