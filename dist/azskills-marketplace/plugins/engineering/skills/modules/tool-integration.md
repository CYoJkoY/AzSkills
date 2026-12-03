---
name: tool-integration
description: Connect AzSkills to the Codex plugin marketplace and produce verified install, upgrade, and removal steps without inventing marketplace behavior.
version: 2.0.0
status: module
family: operations
modes: [install, verify, troubleshoot, remove]
---

# Tool Integration

Turn a Codex target and desired scope into the shortest verified AzSkills marketplace path. This module owns marketplace setup, version checks, and hook-trust verification; it does not own Codex's general configuration or change vendor settings without an explicit request.

## Contract

- Use when: a user wants to install, connect, verify, troubleshoot, or remove AzSkills in Codex.
- Do not use when: the request is to author or improve a capability inside an existing AzSkills Skill.
- Owns: mapping a named client to its registered connection method and safe setup workflow.
- Inputs: client name, project or user scope when known, repository checkout when available, and observed error for troubleshooting.
- Outputs: executable marketplace steps or completed installation, verification result, and recovery/removal instructions.
- Compose with: none; this Skill consults the plugin catalog and the Codex marketplace.
- Gates: use the documented marketplace commands; preview filesystem writes; verify the installed plugin version and hook trust in Codex.

## Modes

| Mode | Use when | Workflow | Output |
| :--- | :--- | :--- | :--- |
| install | The catalog or one plugin is missing | Add the Git or built marketplace, install the needed plugins, review hooks | Installed plugins and hook-trust state |
| verify | A cached plugin may be stale | Compare the reported plugin version with the catalog, then refresh or bump | Current plugin versions and verification result |
| troubleshoot | A setup, upgrade, or discovery step failed | Capture the exact command, marketplace source, plugin version, and error | Root cause and smallest corrective steps |
| remove | The user wants to disconnect AzSkills | Uninstall the plugins, then remove the marketplace when unused | Removal result and remaining Codex configuration |

## Workflow

1. Add the marketplace source: the Git repository directly, or a locally built bundle under `dist/azskills-marketplace`.
2. Install only the plugins the task needs. Each plugin matches on its own description; do not recommend a dispatcher entry.
3. Ask only for a missing value that changes the source or selection: Git checkout versus a fresh local build, and which plugins the project needs.
4. Run `node src/package-plugin.ts --output <directory>` when a local bundle is required. Keep each plugin archive self-contained.
5. Verify in stages: the marketplace lists the catalog plugins, the installed plugin reports the current catalog version, then a new session matches a covered request by description.
6. Review and trust plugin hooks when prompted. Hook trust is keyed to the handler hash, so a changed handler must be reviewed again.
7. For upgrades, refresh the Git snapshot with `codex plugin marketplace upgrade azskills`; bump one stale plugin with `node src/bump-plugin.ts <plugin-id> <release>` instead of republishing the whole catalog.
8. For removal, uninstall the plugins no longer needed and remove the marketplace when it is unused. Preserve unrelated configuration.

## Quality gates

- [ ] The marketplace source and plugin selection are explicit before installation.
- [ ] Hook trust is reviewed after installation or after a handler changes.
- [ ] Verification confirms the installed plugin version and session discovery, not only marketplace presence.
- [ ] Removal names the exact plugins and marketplace and preserves unrelated configuration.

## Output contract

For guidance, return the selected marketplace source, a short ordered setup sequence, one verification action, and the matching removal path. For performed work, include the installed plugin versions and observed verification result. State any Codex behavior that could not be confirmed from the marketplace output as unverified.

## References

- [Plugin catalog](../../tools/catalog/plugins.json) - source of truth for plugin versions and descriptions.
- [Codex guide](../../docs/codex.md) - marketplace setup, upgrades, and hook trust.
- [Packaging CLI](../../src/package-plugin.ts) - deterministic per-plugin marketplace and zip export.
