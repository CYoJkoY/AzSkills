# Third-party notices: RAEA Visual

## RAEA skill snapshot

The reference subset under `references/raea/` is copied from
https://github.com/shinyobjectz/raea-skills at commit
`6c71231e9728a2abc2ef3c896990834d4c9a4f19` (2026-12-03), under the repository's
Apache License 2.0. A copy ships at `LICENSES/Apache-2.0.txt`.

Paths map directly from upstream `skills/raea/` to this plugin's
`references/raea/`:

- `reference/cli.md`
- `reference/sdk.md`
- `reference/files.md`
- `craft/floor.md`
- `craft/ROUTER.md`
- `craft/rubric.md`
- `craft/NOTICE`
- `motion.md`
- `components.md`

The upstream craft attribution, including its Impeccable acknowledgment, is
preserved in `references/raea/craft/NOTICE`. This is a selected reference
snapshot, not the full upstream skill library or an engine distribution.
Trailing whitespace and redundant final blank lines are normalized locally;
the reference text and APIs are unchanged.
Its `raea-tested-against: 0.1.0-rc1` metadata records the upstream skill's
target; it does not claim AzSkills ran or validated the RAEA engine.

## Application mark

`assets/raea-visual.png` uses the RAEA application mark from upstream
`skills/icon.png` at the same commit (also published as `directory/icon.png`).
The source SHA-256 is
`01857189c63d399b61a2a9fe74f65bca7631c187018443654dc89099ff082bd2`.
AzSkills adds the lower-right `Vis` capsule badge and keeps the outer canvas
transparent. The mark identifies the supported software; RAEA's name and mark
remain their owners' property. The repository's Apache license grants no
trademark endorsement.

The routing skill, manifest, production handoff, and badge composition are
AzSkills work. This plugin is not affiliated with or endorsed by the RAEA
project. Its instructions do not bundle or relicense the RAEA application.
