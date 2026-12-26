# Brotato Mod Dev

Install **Brotato Mod Dev** from the AzSkills Codex marketplace. In a Brotato
development project, ask Codex to create, migrate, debug, or package a mod.
The [skill](skills/brotato-mod-dev/SKILL.md) starts with NewContentLoader (NCL)
unless you explicitly choose another loader path.

Open the game root or any subdirectory such as `mods-unpacked/Yoko-YzTato`.
At session start and on each prompt, the plugin checks the nearest
`project.godot` for `config_version=4` and `[application]` name `Brotato`.
It asks Codex to use Brotato Mod Dev first for development and `godot-dev`
for engine support. A folder name alone does not trigger it. For a detached
mod without the game project, name `brotato-mod-dev` in your request.

The plugin ships authoring guidance and a [localization smoke mod](examples/README.md).
It does not install or bundle Brotato, Mod Loader, NCL, the engine, or gameplay
assets, and it does not alter your game installation or settings. Provide your
own Brotato development project and compatible dependencies. Use the separate
**Godot Dev** plugin's configured 3.x runtime for engine checks.

See [the verified source baseline](references/new-content-loader.md) and
[asset attribution](THIRD_PARTY_NOTICES.md).
