# Agent Note: 独立的 AutoHotkey Dev Codex 插件

Status: implemented

## Problem

用户需要从 AutoHotkey 官方文档开发 v1 与 v2 脚本，并希望在 Codex 中有一个独立插件完成这件事。v1 与 v2 语法几乎不兼容，解释器也各自独立；如果代理自己猜测解释器位置，它会运行错误版本，或在没有开发需求时全盘搜索。已有的引擎插件同样把留空的可执行文件设置当作需要回退查找的信号，这与"没配置就是暂时不需要"的真实意图相反。此前还出现过把请求实现成编辑器插件而不是 Codex 插件的偏差，因此形态必须先确定。

## Decision

新增独立 Codex 插件 `autohotkey-dev`（`plugins/autohotkey-dev/`），在 `tools/catalog/plugins.json` 注册为 standalone，附属于 `engineering`，品牌色 `#8B5CF6`。它包含一个技能、v1/v2 各一份官方文档参考和一份运行时参考，设置项 `ahk_1_executable`、`ahk_2_executable` 都是可选的绝对 `.exe` 路径；留空即"当前不需要该版本"，发现钩子只报告未配置，不做 PATH、注册表或全盘搜索。执行只经由 `scripts/run-script.mjs`：先校验路径与主版本（脚本从标准输入读取 `A_AhkVersion`），再以不执行脚本的方式做加载检查（v1 `/iLib *`，v2 `/Validate`）。PreToolUse 守卫拦截可识别的直接解释器命令，包括以自定义文件名调用已配置的路径。

同时修正 `godot-dev`：两个版本的可执行文件设置同样可选，留空时只做静态检查，不再回退到 PATH；路径必须是绝对路径，发现钩子复用同一组设置键。

图标以官方 AutoHotkey 标志为底，右下角加 `Dev` 标识。官方标志的再分发许可并未随附说明，因此已在[第三方声明](../../../../plugins/autohotkey-dev/THIRD_PARTY_NOTICES.md)中署名来源，并在交付 PR 中注明需要维护者确认。

## Alternatives considered

- 把 AutoHotkey 支持并入 `engineering`：会让通用工作流插件携带两套解释器细节，也无法独立配置可执行文件。
- 留空时搜索 PATH 或常见安装目录：能找到解释器，但违背用户的明确要求，并且可能运行错误主版本。
- 只靠技能文字约束：代理仍可直接调用解释器；钩子把可识别的直接调用导向受控执行器，才让配置路径成为唯一入口。
- 共用一个设置键：v1 与 v2 解释器不能互换，分开设置才能让缺失表示"该版本无需求"。

## Consequences

市场新增一个独立插件和一个新图标，README、`docs/codex.md` 与打包回归断言同步更新。用户只需配置正在开发的版本；未配置的版本会以"未配置"而不是错误出现。守卫是基于命令文本的工作流检查，不是进程级沙箱，真正的主版本约束由执行器在运行前验证。参考文档会随官方文档更新而维护，脚本只能在用户提供解释器的机器上完成运行时验证。
