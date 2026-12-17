# Agent Note: Wabi Press 动效语法

Status: implemented

## Problem

用户提供了十四个动态画面相关的上游仓库（affectui、lottie-web、
motion-canvas、anime.js、gifenc、remotion-dev/skills、konva、ola、motion、
two.js、lume、manim、TweenJS、shifty），要求把它们的表现手法融会贯通，
提炼为可执行的动态设计原则，融入 Wabi Press 设计概念与现有的 UI Motion /
Remotion 体系。这些来源分属不同范式：实时交互插值、帧局部渲染、
生成器式时间轴、场景图绘制、声明式 CSS 元素、Lottie 资产、GIF 编码、
语义化数学动画。现有所有权只有两处：`ui-motion` 拥有界面动效，
`remotion-production` 拥有渲染时间与合成。若逐仓库建插件或直接打包代码，
会重复所有权、引入运行时依赖，并把两种时钟混为一谈。许可也不一致：
除 `remotion-dev/skills` 没有许可证文件外，其余均为 MIT。

## Decision

- 在 `plugins/ui-motion/references/` 新增唯一参考
  `wabi-press-motion.md`，作为 Wabi Press 动效语法。`ui-motion` 与
  `remotion-production` 两个模块契约都链接它；它不新建运行时、时不刻度或
  第三个所有权。
- 原则按顺序执行：意义先于运动、静是基底、一次一句视觉语句、
  跨变化保持身份、克制地收敛、停在稳定姿态。动效不能是唯一的状态信号。
- 用「动效谱（motion score）」描述序列：`purpose → anchor → action →
  cadence → settled state → fallback`；成组时补充顺序规则、错峰间隔、
  总时长与交互是否仍可用。错峰值是排程选择，不是令牌或招牌效果。
- 以「一画面，两时钟」区分所有权：实时界面由 `ui-motion` 负责，
  包括宿主令牌、输入能力、减少动效、打断与重定向；渲染合成由
  `remotion-production` 负责，所有影响像素的属性必须由请求帧纯函数导出，
  浏览器时钟、定时器或自动播放的库不能决定捕获画面。
- 机制按角色选择，而不是按库选择：数值插值、节拍组合、弹簧、
  Lottie 资产、交互式 2D 场景图、CSS/3D 混合场景、语义化图解、
  紧凑光栅导出各归其位，并明确边界。选一个所有者拥有每个属性和场景时钟。
- 在 `animation-engine-selection.md` 与 `visual-engine-matrix.md` 增补
  Motion Canvas、Motion、Konva、Two.js、LUME、gifenc、TweenJS/Shifty/Ola
  的适用行；`docs/DESIGN.md` 只增加一段身份性描述并链接该语法，不复制时序表。
- 上游只是方法来源：全部文字用 AzSkills 自己的表述重写，不复制目录、
  提示词、脚本或素材；十四个仓库以固定 commit 记入
  `docs/THIRD_PARTY_NOTICES.md`，无许可证的仓库只作方法论参考。

## Alternatives considered

- 每个仓库做一个插件：能力互相重叠，用户要在十四处选同一件事，
  也会与 `ui-motion` / `remotion-production` 争夺所有权。
- 直接打包上游代码：体量过大、许可混杂，且引入不必要的运行时依赖。
- 把动效规则写进 `docs/DESIGN.md`：DESIGN 拥有的是身份，
  动效行为由 `ui-motion` 拥有；只加一段链接，避免第二个设计文档。
- 只更新引擎对比表：缺少跨来源、可执行的原则与验证方法，
  无法回答「为什么动、动多少、如何验」。

## Consequences

目录不新增插件或依赖；动效语法成为两个插件共享的工艺参考。
`npm run check` 全部通过（类型检查、文档与契约校验、marketplace 与打包回归、
工程工作流、30 条决策记录）。`dist/azskills-marketplace/` 快照按源文件精确
复制同步，不重新生成。上游后续更新不会自动进入插件，需要时按固定 commit
复核；`remotion-dev/skills` 因无许可证只吸收方法论。
