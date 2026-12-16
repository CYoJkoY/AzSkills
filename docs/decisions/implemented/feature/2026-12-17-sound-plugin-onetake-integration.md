# Agent Note: 动效与音效上游整合

Status: implemented

## Problem

用户提供了四个动效与音效相关的上游技能仓库：`feitangyuan/onetake`，
`Shouzhuo03/Shouzhuo-SFX-skill`，`lgwanai/sound-skill`，`vibe-motion/sound`。
现有目录里，动效已经由 `remotion-production` 的 motion/video 模式承担，但没有
音效归属；如果四个仓库都做成插件，会重复动效的所有权，也会把三个互相重叠的
音效技能拆散。上游体量大、许可不一致：onetake 是 PolyForm Noncommercial
1.0.0，lgwanai 与 vibe-motion 没有许可证文件。

## Decision

- onetake **完全融入**现有插件：在 `plugins/remotion-production/references/`
  新增 `onetake-motion.md`，由 `motion-composition.md` 与
  `skills/modules/remotion-production.md` 的 References 指向。短格式动效片的
  拆解、节奏与连续性、镜头操作、分段渲染、音效配色与验证都写进该参考。
- 三个音效仓库合并为一个**独立插件** `sound`（`plugins/sound/`），在
  `tools/catalog/plugins.json` 注册，`parent` 为 `visual-production`。它包含一个
  `sound` Skill，模式为 `sfx`、`library`、`voice`、`asr`、`mix`，以及四份参考：
  `sfx-synthesis.md`、`sfx-library.md`、`voice-production.md`、
  `audio-analysis.md`。
- 音效之所以独立：音频有自己的时间对齐、来源许可、转写、混音与测量工作流，
  与画面所有权不同；但交付契约仍挂在 `visual-production` 之下。
- 上游只作为方法来源，全部文字用 AzSkills 自己的表述重写，不复制目录、提示词、
  脚本、样本或素材。四个仓库以固定 commit 记入 `docs/THIRD_PARTY_NOTICES.md`；
  无许可证的仓库只记名参考。
- 图标为原创 SVG：绿色圆角方形上的波形条，右下角奶白色胶囊内为深色 `Sfx`，
  胶囊几何与 `Dev`/`Vis`/`Doc` 角标一致；导出 512×512 PNG。

## Alternatives considered

- 把音效并入 `remotion-production`：让一个插件同时拥有画面和混音，且无法单独安装。
- 三个音效仓库各做一个插件：能力重叠，用户要在三处选同一件事。
- 直接打包上游：体量大、许可混杂，且多数内容超出插件范围。

## Consequences

目录增加第九个独立插件和一个新图标；README、`skills/SKILL.md`、插件目录与
打包回归断言同步更新。验证使用 `npm run check`，并重新生成路由、刷新 marketplace
打包。上游后续更新不会自动进入插件，需要时按固定 commit 复核。
