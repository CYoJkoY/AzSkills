# Third-party runtime

The AzSkills launcher is MIT licensed. It resolves Headroom 0.46.0
(`headroom-ai[mcp]`) from PyPI, maintained by Headroom Labs under Apache-2.0.
Headroom's installed distribution carries its upstream license and dependencies.
Source: https://github.com/headroomlabs-ai/headroom/tree/v0.46.0

When uv is absent, the launcher downloads the official uv 0.14.0 release from
https://github.com/astral-sh/uv through gh and checks its release SHA-256 digest.
uv is maintained by Astral under MIT or Apache-2.0. Its official distribution
contains its license notices. Runtime caches are persistent installation state,
not project temporary files.
