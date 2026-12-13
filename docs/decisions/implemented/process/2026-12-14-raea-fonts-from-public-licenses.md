# Agent Note: 只用公开授权的字体，并打包加载

Status: implemented

## Problem

RAEA Visual 原先对字体只有两条要求：总是设置 `fontFamily`（因为引擎默认字体是衬线），
以及从 brand kit 取字。问题有三层。其一，“从 brand kit 取字”并不保证字体可用：
`raea brand` 从网站读到的 `--brand-font` 可能是商用字体或系统字体。其二，字体文件缺失
时渲染会静默回退，画面里出现没人选择过的衬线字。其三，没有规范说明字体从哪里来、
如何打包、许可放在哪里、何时需要署名。用户要求：全部使用公开字体，开源／无限制／
限制少／只需要署名的优先。

## Decision

把“每一处字体都是公开字体，并随项目打包、加载”定为 RAEA Visual 的硬性规范：

- 优先 SIL OFL、Apache-2.0、CC0 或公有领域；其次只要求署名的字体。绝不使用商用、
  “仅个人使用”或系统独占字体（Arial、Helvetica、SF、Segoe），也绝不使用许可禁止本片
  用途的字体。一个字体，至多两个，对比靠字号和字重。
- 字体文件与许可文本放在项目的 `media/fonts/`，记录来源页、作者与许可，按许可要求署名；
  在品牌 CSS 或 `<style>` 里用 `@font-face` 声明（每个字重和样式一条），再用
  `loadFont`（`raea/text`）加载，使它按自身字形测量。
- 每处文字都设置 `fontFamily`，引擎默认的衬线字绝不进入成片；在渲染图里核对实际
  字体，而不是看代码。brand kit 指名的字体不公开时，换用最接近的公开字体，保留品牌的
  字号、字重与层级，并在 DIRECTION.md 里一行写明替换。

规范落在 RAEA Visual 的 `SKILL.md`（新增 Fonts 一节、描述、Contract 的 Owns 与 Gates、
组合规则、质量门）、`motion.md` 的核心规则 2 与 9、`craft/rubric.md` 的“Type that isn't
set”一节、`craft/floor.md` 的 Verify 与 Never 段，以及 `components.md` 的库组件说明。
`references/raea/` 是上游快照，这里在 AzSkills 自己的副本里做本地化修改，并记录在此。

## Alternatives considered

- 只沿用 brand kit 的字体：网站可能用商用字体，且缺失时静默回退，无法保证可用与授权。
- 只禁止个别坏字体：名单永远不全，也不能说明字体该从哪来、如何打包。
- 允许任意“免费”字体：许多免费字体只限个人使用，不能用于客户的成片。
- 只在 SKILL.md 写一条规则而不改参考文档：模型会先读到 `motion.md`、`floor.md` 和
  `rubric.md`，规则会被抵消。

## Consequences

排字的工作变成“选择授权明确的字体、打包、声明、加载、核对渲染”。代价是需要维护
`media/fonts/` 里的文件与许可，并为每个字重写 `@font-face`；收益是成片里的字体确定、
可再分发，且不会突然变成衬线回退字。上游 RAEA 的 `typeset` 指南仍把字体指向 brand kit；
本插件的本地化规范在快照之上补上了授权与加载的要求。

验证：`npm run validate`（技能与目录校验）与 `node src/test-package-plugin.ts`（打包产物
包含更新后的参考文件与 SKILL.md）；`dist/azskills-marketplace` 由
`node src/package-plugin.ts --output dist --refresh` 重建。
