# Agent Note: winc-dev 是帮助开发 Winc 插件的 Codex 插件

Status: implemented

## Problem

最初的请求是根据 Winc 与 winc-registry 源码制作 "Winc Dev"，用于帮助开发或安装 Winc 插件。上一版把它实现成了 Winc 编辑器自身的声明式插件：`plugins/winc-dev/plugin.json` 是 Winc 清单，工具栏按钮只运行 Cargo 检查、测试和 `winc plugin check`。这既不是用户要的形态，也无法在 AzSkills 市场中被识别为一个独立的 Codex 技能。Winc 插件是声明式目录，其清单、贡献点、权限和注册流程都有独立规范，需要一份真正讲清这些内容的 Codex 技能。

## Decision

把 `plugins/winc-dev` 改写为独立 Codex 插件：`.codex-plugin/plugin.json` 声明清单，`skills/winc-dev/SKILL.md` 以 author、review、install、publish 四种模式覆盖 Winc 插件的开发与安装，`references/` 分别维护清单字段、`winc plugin` 编写命令、安装与开发加载、注册表发布。插件登记在 `tools/catalog/plugins.json` 中，kind 为 standalone、附属于 engineering，品牌色 `#3A66F5` 取自 Winc 图标的蓝色折面。图标沿用官方 Winc 标志，并在右下角加上 Dev 角标。

Winc 编辑器插件形态被撤回：它占用同一个插件 id，却只提供几条 Cargo 命令，既不解释插件规范，也无法在市场中说明自己是开发工具。Winc 自带的 `winc plugin check` 是权威校验器，需要 Winc 可执行文件与完整插件目录，因此由技能指导代理在任务中显式运行，而不是由 Codex hook 自动触发。详细用法由[技能入口](../../../../plugins/winc-dev/skills/winc-dev/SKILL.md)维护，图标来源与许可说明见[第三方声明](../../../../plugins/winc-dev/THIRD_PARTY_NOTICES.md)。

## Alternatives considered

- 保留 Winc 编辑器插件并补充说明：改动最小，但用户要的是 Codex 技能，Winc 插件无法被 AzSkills 市场当作独立技能发现。
- 只写一份 Winc 插件规范的参考资料：缺少契约、模式和工作流，代理难以据此完成编写、检查与安装。
- 为 `winc-dev` 增加 Codex hook：`winc plugin check` 依赖本机 Winc 可执行文件与完整插件目录，在每次编辑时运行不可靠，也容易在代理未准备目录时制造噪声。

## Consequences

市场中新增一个可独立安装的 Codex 插件，并通过按需读取四份参考控制上下文成本。技能覆盖清单字段、贡献点、权限、本地化、编写命令、安装来源与注册流程；代价是它必须随 Winc 规范更新而维护，且不能替代 Winc 自身的校验器。图标派生自 GPL-3.0 的 Winc 素材，相关署名与许可已记录在插件内的第三方声明中。
