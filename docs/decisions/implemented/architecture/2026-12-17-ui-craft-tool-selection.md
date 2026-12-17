# Agent Note: UI 工艺工具取舍与可执行状态契约

Status: implemented

## Problem

用户给出十四个 GitHub 链接（请求称十五个，实际列表为十四个），涵盖技能方法、
设计系统、字体、React 组件、图标、动效、提示、渲染测试与性能审计，要求 AzSkills
按现有 Node 22、TypeScript、Markdown/CSS 插件架构选用合适工具、避免重复安装，
并以资深设计师和前端工程师的标准升级项目审美。

AzSkills 不是一个业务前端：它的交付物是 Codex 插件，由 Markdown 契约、
TypeScript hooks/guards 和一份 CSS 设计系统组成。现有设计契约已经覆盖层级、
令牌、状态枚举、图标网格和 TUI；缺口不在原则，而在可执行的证据：
预览没有演示 pending、加载、空、错、离线与部分数据，也没有滚动边界和转场；
按钮、滚动和状态反馈只写在文档里，无法在浏览器中逐项查看。

十四个来源分属不同层：有的已经是既有契约的方法来源，有的是目标项目的可选依赖，
有的只适用于 React 组件库或 Web 性能审计。若逐仓库安装，会重复所有权、
引入无关运行时，并让插件架构依赖前端框架。

## Decision

- 不把任何上游仓库打包成依赖或新插件。每个来源只归入三种处理之一：
  吸收方法（已有或本次补强）、对目标项目给出条件性建议、或明确不引入。
  取舍表与固定 commit 见 `docs/THIRD_PARTY_NOTICES.md`。
- `taste-skill`、`ui-ux-pro-max-skill`、`emilkowalski/skills`、`motion`、
  `sonner`、`lucide` 与 `radix` 的方法保留在既有的 `ui-design`、
  `design-system`、`style-presets` 与 `ui-motion` 契约中；不重复复制到新的技能。
  `fontsource`、`shadcn-ui/ui`、`radix-ui/primitives`、`storybook` 只作为目标项目
  已有相应栈时的建议，AzSkills 自身不适用。
- `playwright`、`lighthouse`、`axe-core` 属于交付前验证工具，不是设计依赖。
  本机已有 Playwright，但没有它自带的 Chromium 或 headless shell，因此本次
  通过 Playwright 驱动系统 Microsoft Edge 做真实渲染检查；
  Lighthouse 与 axe 只在目标是 Web 产品时按需调用。
- 新增复核 `unslop-anything`（MIT，commit
  `645fc9898720588c8d4a0d2c4ef3035bbaea280a`）的方法取舍：吸收其先诊断再治疗、
  按影响选择改动幅度、真实性优先、把检测结果当线索核实、保护页面 wiring、
  identity-hidden / neighbor specificity checks 和 fresh-context 复核；这些规则并入
  `ui-design` 已有参考，不另建插件或复刻检测器、评分报告、项目状态目录。
- Wabi Press 保持纸墨身份与现有类名、主题 API、别名兼容。新增的能力是
  可执行的状态与滚动层：`wb-skeleton`、`wb-empty`（含 error/offline）、
  `wb-notice`、`wb-scroll`（稳定滚动槽、contained overscroll、边缘阴影）、
  `wb-view-in`，以及 pending 按钮的 `aria-busy` 环形反馈。
- 每个状态同时给出文字或字形，不只靠颜色；reduced motion 下加载环保持静态
  轮廓、骨架去掉流光、转场直接落到终态；粗指针设备把控件提升到 44px。
- 预览页成为可执行证据：按钮的 pressed/pending/disabled、pending→结果的可播报
  流程、骨架、四种空态、滚动容器与可重放的转场都能在明暗主题和窄屏中查看。

## Alternatives considered

- 逐仓库建插件或安装依赖：十四个来源能力重叠，用户要在多处选择同一件事，
  也会把 React、字体或性能工具绑进一个与业务前端无关的插件仓库。
- 只写一份研究摘要：没有可执行状态，无法回答「按钮按下之后发生什么」
  「列表滚动时边界是否清晰」「错误能否恢复」，审美升级也无从验证。
- 另建一套独立的设计系统：会与现有 Wabi Press 争夺所有权并破坏类名与主题
  兼容性；在现有 CSS 中增量补齐状态层，代价更小、证据更直接。
- 把 Playwright、Storybook、Lighthouse 纳入常规依赖：对单页预览而言过重，
  Storybook 需要组件库规模，Lighthouse 只在 Web 交付时有意义。
- 安装或复制 `unslop-anything` 的检测器与自动报告：其跨 Web 和原生的
  JavaScript 规则引擎、访问目录约定与本仓库 Markdown/CSS 契约无直接运行时接口；
  检测会跳过大量路径，模式命中还需人工确认。吸收可迁移方法并使用已有验证栈，
  更符合插件边界，也避免把启发式当成设计结论。

## Consequences

目录不新增运行时依赖；设计系统仍是唯一的 CSS 权威，预览与文档引用同一组令牌。
代价是状态层集中在 `wabi-press.css`，新增类名需要后续维护。
验证证据：`npm run check` 的既有门禁继续覆盖类型、文档契约、TUI 矩阵与工程
工作流；预览用 Playwright 驱动 Microsoft Edge，在 1280px 与 320px、
明暗主题与 reduced-motion 下检查，结果记录在对应 issue/PR。
尚存缺口：预览是静态示例，不替代真实产品中的数据流；axe 与 Lighthouse
未对预览运行，因为它们不是本次交付目标的 Web 产品。

后续补强：针对平静、浅色的“新模板”补上审查提示，并明确提示只是假设；
真实度、任务路径、既有 wiring 与产品差异由 ui-design 工作流负责检查，
并记录实际运行的验证与未检查事项。该增量继续使用现有 Node、TypeScript、
Markdown/CSS 和插件打包方式，不增加运行时依赖。
