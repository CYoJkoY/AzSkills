# Agent Note: 取真实公开音乐并用 ffmpeg 处理，而非用模型生成音乐

Status: implemented

## Problem

RAEA Visual 的规范把音乐指向了生成：`motion.md` 的核心规则让音乐由 TokenSynth 乐器或
`sao()` 生成，`floor.md` 的 Never 段写着“生成音频是允许的”，而快照里的 `music` 指南又把
一整条音乐床交给 `raea gen music`。SAO（Stable Audio Open Small）在本机生成的是静态、
保持型的织体：它适合音效，做不出有动机、和声推进和节奏的音乐，结果是整段视频垫着一段
几乎不动的声音。用户明确要求：音乐应当去寻找公开的音乐，并用 ffmpeg 处理之后获得，而不是
用模型生成。

## Decision

把“音乐来自真实公开录音并经 ffmpeg 处理”定为 RAEA Visual 的硬性规范：

- 音乐取自允许该片使用的公开音乐来源（公有领域、CC0，或需署名的 CC-BY），记录来源页、
  作者与许可，并把许可文本放在文件旁；不使用 NC、ND、SA、share-alike 或“仅个人使用”的曲目。
- 下载后不得原样放入：先用 ffmpeg 裁剪到剪辑长度、调整电平、加淡入淡出、对齐响度，再进入
  合成。`raea media`（trim、loudness、audio 等）是同一批操作的原生实现，`raea ffmpeg`
  与 `raea ffprobe` 会把常见命令行转成这些动词；`raea song` 读取歌曲的节拍与段落，让画面
  与音乐共用节拍。
- 一首曲子的音乐绝不用 SAO、TokenSynth、`raea gen music` 或手写的音符（Tone.js、合成器）
  生成。SAO 与 TokenSynth 只用于音效、拟音和缺失的音色，Pocket TTS 旁白允许。

规范落在 RAEA Visual 的 `SKILL.md`（新增 Music 一节、描述、`audio` 模式、门禁与质量门）、
`motion.md` 的核心规则 8、`craft/rubric.md` 的“听起来像生成”一节和 `craft/floor.md` 的
Never 段。`references/raea/` 是上游快照，这里在 AzSkills 自己的副本里做本地化修改，并记录
在此。

## Alternatives considered

- 保留现状，只靠品味提示：与 `floor.md` 自相矛盾，且无法阻止模型生成一段静态音乐床。
- 保留 `raea gen music`，只禁止本地的 SAO/TokenSynth：云端生成同样是“模型生成”，没有解决
  问题。
- 允许 Tone.js 手写配乐：能控制动机与和声，但仍是合成而非真实录音，用户要的是公开音乐。
- 只在 SKILL.md 写一条规则而不改参考文档：模型会先读到 `motion.md` 和 `floor.md` 里相反的
  指示，规则会被抵消。

## Consequences

RAEA Visual 的音乐工作变成“寻找、授权、处理、对齐节拍”，采样库与 SAO 回归音效与拟音的
本职。代价是需要维护来源与许可记录，并需要可用的公开音乐与 ffmpeg（`raea media`）。上游
RAEA 自身的 `music` 指南仍把音乐指向生成；本插件的规范与之不同，以上游安装版的行为为准，
但本插件的本地化规范优先于快照。

验证：`npm run validate`（技能与目录校验）与 `node src/test-package-plugin.ts`（打包产物
包含更新后的参考文件与 SKILL.md）；`dist/azskills-marketplace` 由
`node src/package-plugin.ts --output dist --refresh` 重建。
