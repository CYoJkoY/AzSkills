# Third-Party Notices

This plugin packages the `sctl` Skill documentation and command reference text
from https://github.com/scriptscat/sctl (GPL-3.0), inspected at commit
`832530a`. The upstream repository is licensed under GPL-3.0, and the full
license text is included at `LICENSES/GPL-3.0.txt`.

AzSkills ships the Skill prose and reference guides only. It does not bundle
the `sctl` binary, the sctl Browser or ScriptCat extensions, or any upstream
source code. The hooks in `codex-plugin/hooks/` are original AzSkills code that
enforces the upstream safety guidance; they do not modify the upstream tool.

`sctl` is a project of ScriptCat (https://github.com/scriptscat). This plugin
is not affiliated with or endorsed by the upstream project.
