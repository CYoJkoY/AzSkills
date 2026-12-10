# Token Architecture Reference

Load this reference for `design-system` `build` and `audit` modes when defining
or reviewing a token layer. The canonical `design-system` contract owns scope,
gates, and output. This reference supplies the token-model detail only.

## Three layers

- Primitive tokens: raw values with no meaning (`blue-500`, `space-4`,
  `radius-md`). They are the palette, not the decisions.
- Semantic tokens: roles that map to primitives (`color-text`, `color-surface`,
  `color-danger`, `space-inline-md`). Components consume these.
- Component tokens: per-component decisions (`button-bg`, `card-radius`) that
  reference semantic tokens. Use sparingly; most components should consume
  semantic tokens directly.

Components reference semantic or component tokens, never primitives. That is
what makes theming and dark mode possible without touching components.

## Naming

- Name by role and context, not by appearance: `text-muted`, not `gray`.
- Keep a consistent grammar: `category-role-variant-state` where needed
  (`color-border-strong-hover`).
- One concept, one name. Two tokens for the same role is drift waiting to
  happen.

## States and variants

- Define states once (hover, focus, active, disabled, selected, error) as a
  pattern and apply it consistently, rather than inventing per component.
- Focus is a token, not an afterthought; it must be visible on every surface.
- Variants (size, tone, emphasis) multiply quickly. Keep the matrix small and
  justify each axis.

## Audit

- Find hard-coded values in components that should be tokens; these are the
  real gaps.
- Find unused tokens; they either signal an incomplete migration or dead
  decisions.
- Check that dark mode and high-contrast mode resolve every semantic token.
- Check that the token file is the single source; generated outputs are derived,
  never edited by hand.
