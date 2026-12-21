/**
 * 皮肤 token 契约 —— 唯一真相来源
 *
 * 这里是「一套皮肤需要提供哪些 token」的唯一清单：
 * - 运行时校验（validate.ts）直接读本文件，不再另抄一份
 * - styles/index.css 的映射表与本文件一一对应；新增 token 时两处同步
 * - skins/_base.css 提供的默认值也算「能解析」，
 *   因此校验的是最终**计算值**，而不是"这套皮肤自己写了哪些行"
 *
 * 分层与「谁提供值」的约定见 skins/_base.css 顶部说明。
 */

/**
 * 必须能解析出非空值的 token。
 *
 * 缺失会造成静默失效（透明背景、消失的边框、看不见的文字），
 * 所以在开发模式下逐套皮肤实检，一旦缺失立即在控制台报警。
 */
export const REQUIRED_TOKENS: readonly string[] = [
  // 背景
  "--c-bg",
  "--c-surface",
  "--c-surface-2",
  "--c-surface-hover",
  "--c-surface-active",
  // 玻璃
  "--c-glass-bg",
  "--c-glass-filter",
  "--c-glass-strong-bg",
  "--c-glass-strong-filter",
  // 边框
  "--c-border",
  "--c-border-strong",
  // 文本
  "--c-text",
  "--c-text-secondary",
  "--c-text-muted",
  "--c-text-faint",
  "--c-placeholder",
  // 强调
  "--c-accent",
  "--c-accent-hover",
  "--c-accent-foreground",
  "--c-accent-soft",
  // 列表 / 导航的选中底色：必须比 accent-soft（光晕、胶囊）明显，
  // 否则在纯黑/纯白底上几乎看不出哪一项被选中
  "--c-selection-bg",
  // 语义
  "--c-error",
  "--c-error-bg",
  "--c-success",
  "--c-warning",
  "--c-warning-bg",
  "--c-scrim",
  "--c-on-scrim",
  // 图表：用量统计的四个系列色 + 填充块内文字色。
  // 顺序固定为 缓存读取 / 输入 / 缓存写入 / 输出，换肤不改变语义。
  "--c-chart-cache-read",
  "--c-chart-input",
  "--c-chart-cache-write",
  "--c-chart-output",
  "--c-chart-ink",
  // 代码 diff：与 success / error 分开，允许更鲜明的高亮（正文采用对比更强的色）
  "--c-diff-add",
  "--c-diff-add-bg",
  "--c-diff-del",
  "--c-diff-del-bg",
  // Git 状态色：固定语义，不随皮肤主色变化（暗色默认在 _base.css，浅色皮肤覆盖）
  "--c-git-added",
  "--c-git-modified",
  "--c-git-deleted",
  "--c-git-renamed",
  "--c-git-copied",
  "--c-git-conflicted",
  // Agent 标识色槽位（色值默认在 _base.css，皮肤可覆盖）
  "--c-agent-amber",
  "--c-agent-violet",
  "--c-agent-sky",
  "--c-agent-teal",
  "--c-agent-rose",
  "--c-agent-lime",
  // 气泡
  "--c-bubble-user",
  "--c-bubble-user-text",
  "--c-bubble-border",
  "--c-bubble-shadow",
  // 输入
  "--c-input-bg",
  "--c-input-border",
  "--c-input-border-focus",
  // 滚动条
  "--c-scrollbar",
  "--c-scrollbar-hover",
  // 阴影
  "--c-shadow",
  "--c-shadow-sm",
  // 字体
  "--c-font-size",
  // 行高量表：微字 / 辅助 / 正文 / 长文 / 标题
  "--c-leading-micro",
  "--c-leading-caption",
  "--c-leading-body",
  "--c-leading-prose",
  "--c-leading-title",
  "--c-font-sans",
  "--c-font-mono",
  "--c-font-wordmark",
  "--c-display-tracking",
  // 圆角
  "--c-radius-sm",
  "--c-radius-md",
  "--c-radius-lg",
  "--c-radius-xl",
  "--c-radius-2xl",
  "--c-radius-input",
  // 形状类圆角（圆形 / 胶囊），与刻度分开
  "--c-radius-full",
  // 按钮专用圆角：改按钮只动这一处
  "--c-btn-radius",
  "--c-progress-radius",
  // 布局
  "--c-layout-sidebar",
  "--c-layout-session-list",
  "--c-layout-workspace",
  "--c-layout-drawer",
  "--c-layout-drawer-xl",
  "--c-layout-header",
  "--c-layout-titlebar",
  // Windows 窗口关闭键的悬停色（固定语义色，不随皮肤强调色变化）
  "--c-window-close",
  "--c-window-close-foreground",
  "--c-layout-content",
  "--c-layout-wide",
  "--c-layout-modal-w",
  "--c-layout-modal-h",
  "--c-layout-menu",
  // 用量图表高度与聊天单列最大宽度（与组件布局保持一致）
  "--c-layout-chart",
  "--c-layout-chat-column",
  "--c-layout-form",
  // 间距（皮肤可变层）
  "--c-space-inset",
  "--c-space-row",
  "--c-space-card",
  "--c-space-stack",
  "--c-space-section",
  "--c-space-page",
  "--c-space-sidebar",
  // 控件尺寸
  "--c-size-avatar",
  "--c-size-icon-btn",
  // 工具条 / 文件树等高频结构尺寸：组件不再写任意值
  "--c-size-control",
  "--c-size-control-sm",
  "--c-size-control-lg",
  "--c-size-toolbar-max",
  "--c-size-chip-x",
  "--c-size-chip-gap",
  "--c-size-icon-sm",
  "--c-size-icon-xs",
  "--c-size-badge",
  "--c-size-indicator",
  "--c-size-dropdown",
  "--c-size-dropdown-wide",
  "--c-size-side-panel",
  // 动效
  "--c-motion-instant",
  "--c-motion-fast",
  "--c-motion-base",
  "--c-motion-slow",
  "--c-motion-loop",
  "--c-ease-standard",
  "--c-ease-out",
  "--c-ease-in",
  "--c-ease-spring",
  // 按钮
  "--c-btn-primary-bg",
  "--c-btn-primary-border",
  "--c-btn-primary-text",
  "--c-btn-primary-shadow",
  "--c-btn-danger-text",
  "--c-btn-ghost-border",
  "--c-btn-ghost-text",
  "--c-btn-ghost-hover-text",
  "--c-btn-ghost-hover-border",
  "--c-btn-ghost-hover-bg",
  "--c-btn-round-bg",
  "--c-btn-round-border",
  "--c-btn-round-text",
  "--c-btn-round-shadow",
  "--c-btn-round-hover-text",
  "--c-btn-round-hover-border",
  // 芯片
  "--c-ring-border",
  "--c-ring-shadow",
  // 侧栏
  "--c-sidebar-bg",
  "--c-sidebar-texture",
  // 进度条
  "--c-progress-height",
  "--c-progress-track",
  "--c-progress-fill",
  "--c-progress-glow",
];

/**
 * 每套皮肤必须显式声明的 token（不能只依赖 _base.css 的兜底默认值）。
 * 与 REQUIRED_TOKENS 的区别：这些项影响明暗对比，默认值只是形状保底。
 */
export const SKIN_DECLARED_TOKENS: readonly string[] = [
  "--c-text-faint",
  "--c-placeholder",
  "--c-warning",
  "--c-warning-bg",
  "--c-scrim",
  "--c-on-scrim",
  "--c-agent-amber",
  "--c-agent-violet",
  "--c-agent-sky",
  "--c-agent-teal",
  "--c-agent-rose",
  "--c-agent-lime",
  "--c-git-added",
  "--c-git-modified",
  "--c-git-deleted",
  "--c-git-renamed",
  "--c-git-copied",
  "--c-git-conflicted",
];

/**
 * 可选 token：使用处都带 var() 第二参数兜底，未声明即表示该皮肤
 * 不需要对应的装饰或刻意采用默认值。
 */
export const OPTIONAL_TOKENS: readonly string[] = [
  // 内容页纸面：声明即为「画布 + 浮起的白纸」的层叠皮肤
  "--c-page-bg",
  "--c-page-shadow",
  "--c-page-inset",
  // 列表侧栏（会话 / 工作区）
  "--c-panel-bg",
  // 第三阶表面：浮层 / 输入框 / 抬起卡片（新皮肤使用，旧皮肤未声明时走兜底）
  "--c-surface-3",
  // 焦点光晕：输入区与品牌时刻的柔和外环
  // 材质：倒角高光 / 倒角暗边 / 浮起阴影 / 凹陷阴影
  "--c-bevel-highlight",
  "--c-bevel-shadow",
  "--c-raised-shadow",
  "--c-inset-shadow",
  // 板材：侧栏环境光 / 卡片渐变 / 列表托盘渐变
  "--c-sidebar-glow",
  "--c-card-gradient",
  "--c-panel-gradient",
  // 选中态：半透明强调色叠层。深色皮肤需要更高的不透明度才看得清
  "--c-sel-top",
  "--c-sel-bottom",
  // 终端容器背景（由 TerminalView 按当前皮肤写入，styles/index.css 兜底读 --c-surface）
  "--c-terminal-bg",
  // 焦点光晕：保留给品牌时刻/输入区柔光环使用
  "--c-glow",
  // 卡片悬浮时的抬升阴影（未声明时退回 --c-raised-shadow）
  "--c-hover-shadow",
  // 分区色：页面身份用的低饱和色相，只落在页头图标 / 卡片图标 / 关键读数上
  "--c-hue-teal",
  "--c-hue-amber",
  "--c-hue-rose",
  "--c-hue-moss",
  "--c-hue-sky",
  // 设置页可选字体族；选项清单见 skins/typography.ts
  "--c-font-preset-system",
  "--c-font-preset-yahei",
  "--c-font-preset-mono",
  "--c-font-preset-source-han",
  "--c-font-preset-simsun",
  "--c-font-preset-kaiti",
];

/**
 * 派生 token：由 styles/index.css 从基准字号算出，皮肤不需要也不应该声明。
 *
 * 列在这里是为了让「CSS 里出现的每个 --c-* 都能被契约解释」这条守卫成立 ——
 * 防止将来有人在组件里临时加一个没人管的变量。
 */
export const DERIVED_TOKENS: readonly string[] = [
  "--c-chat-font-size",
  "--c-font-size-micro",
  "--c-font-size-caption",
  "--c-font-size-meta",
  "--c-font-size-body",
  "--c-font-size-body-lg",
  "--c-font-size-title",
  "--c-font-size-heading",
  "--c-font-size-display",
  "--c-font-size-hero",
];
