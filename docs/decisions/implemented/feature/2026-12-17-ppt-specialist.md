# Agent Note: PPT 制作采用独立的 Doc 专家插件

Status: implemented

## Problem

八个公开技能分别强调证据链、学术叙事、模板编辑、可编辑制作和印刷海报，但默认主题、工具及审批步骤彼此不一致。已有 scientific-presentation 维护科研传播标准，frontend-slides 负责 HTML；需要让原生 PPTX 请求有明确入口，同时避免重复维护科研质量政策。

## Decision

新增独立 `ppt` 插件，附属于 visual-production，使用用户指定的 `Doc` 角标。主图为演示屏和数据图，与同样使用 Doc 字样的 academic-writing 区分。独立入口覆盖 deck、paper、defense、template、poster、review 六种模式；以来源与主张账本、单一逐页计划、对象处理策略、原生模板编辑和最终文件渲染验收为共同契约。

visual-production 保留科研叙事和质量政策；scientific-presentation 在 PPTX 和印刷制作时交给可用的 ppt 专家，HTML 仍交给 frontend-slides。插件不捆绑第三方运行时，不强制固定主题或页数，也不把样片变成额外审批步骤。详细取舍由[八源提炼](../../../../plugins/ppt/references/source-practices.md)维护，当前用法由[技能入口](../../../../plugins/ppt/skills/ppt/SKILL.md)维护。

## Alternatives considered

- 扩充 scientific-presentation：安装单元更少，但把原生模板、文件编辑和印刷验收细节塞入科研传播契约，入口范围与 HTML 制作混淆。
- 分别引入八个技能：保留各自专长，但主题、工具、页数和审批默认冲突，运行依赖及维护成本增加。
- 只增加资料链接：改动最小，但不能建立可调用的制作、证据与验收契约。

## Consequences

新增独立安装单元，并通过按模式读取六份参考控制上下文成本。可编辑性、证据强度和最终导出验收都有明确责任边界；代价是需要用户环境提供制作和渲染工具。缺少渲染能力时只能报告未完成视觉验收，不能把文件解析成功当作完整放映验证。上游仅研究方法，不分发其脚本、模板、素材或提示词；许可证观察与固定版本记录见[来源说明](../../../THIRD_PARTY_NOTICES.md)。
