# Agent Note: 独立的论文书写插件

Status: implemented

## Problem

用户提供了三个论文书写技能仓库，希望把它们整理成一个专门用于论文书写的插件，
并要求插件图标带右下角 `Doc` 标识。Writing 已有的 medical-manuscript 分支只覆盖
医学稿件的 IMRAD 结构和报告规范；跨学科的论证、文献定位、参考文献核查、结果报告、
审稿式批评与 rebuttal 没有统一归属。三个上游仓库体量很大，且
`duyunzhoudyz/dyz-med-paper-skills` 使用 PolyForm Noncommercial 许可，不能直接搬运。

## Decision

新增独立插件 `academic-writing`（`plugins/academic-writing/`），在
`tools/catalog/plugins.json` 注册，`parent` 为 `writing`。它包含一个
`academic-writing` Skill 和六份参考规范：论证结构、文献定位、参考文献与数字完整性、
结果报告、审稿与答复、学术文风。插件覆盖 `draft`、`position`、`verify`、`review`、
`rebuttal`、`report`、`polish` 七种模式，并与 Writing 的医学稿件分支分工：
Writing 保留期刊面向的 IMRAD 与报告规范契约，本插件负责证据与引用层。

上游材料只提炼方法，用 AzSkills 自己的文字重写，不复制目录、清单原文或脚本。
三个仓库在 `docs/THIRD_PARTY_NOTICES.md` 以固定 commit 记名；非商业许可的仓库
仅作为思路参考。

图标为原创 SVG，经 ImageMagick 转成 512×512 透明 PNG：深绿色文稿加勾选标记，
右下角奶白色胶囊内为深色粗体 `Doc`，胶囊位置、圆角、填充和字体与目录内其他独立
插件图标的 `Dev`/`Vis` 角标一致。

## Alternatives considered

- 并入 Writing 的 `document-writing`：会与已有医学稿件分支重复，并让一个模块同时
  承担期刊格式和跨学科证据工作。
- 直接打包三个上游仓库：体量大、许可混杂，且大量内容超出插件范围。
- 只做医学方向：用户给的参考里有两份医学材料，但第一份和需求本身是通用论文书写。

## Consequences

目录增加第八个独立插件和一个新图标，安装 Writing 的用户可按需再装
`academic-writing`。Issue 模板、README、`skills/SKILL.md` 与打包回归断言同步更新。
验证使用 `npm run check`，并重新打包 marketplace。上游仓库后续更新不会自动进入
插件，需要时再按固定 commit 复核。
