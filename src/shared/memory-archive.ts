/**
 * 记忆自动归档 — 纯函数（主进程 / 测试共用）
 *
 * - 关键词门禁：本轮用户消息命中偏好信号词才继续；
 * - 归纳 prompt 与 JSON Schema；
 * - 模型输出解析（ops 数组）。
 *
 * 真正的模型调用、宿主校验与落库在主进程 memory/archive.ts。
 */

import {
  EMPLOYEE_MEMORY_KINDS,
  GLOBAL_MEMORY_KINDS,
  isMemoryKindForScope,
  PROJECT_MEMORY_KINDS,
} from "./memory.ts";
import type { MemoryKind } from "./types/memory.ts";

/**
 * 偏好信号关键词（多字词优先，避免「别」这类单字误伤「特别 / 区别」）
 *
 * 客户端支持 7 种界面语言：zh-CN / zh-TW / en / ja / ko / es / ru。
 * 按语言分组维护，匹配时统一转小写后做子串包含。
 *
 * 只收录明确的长期偏好 / 纠偏 / 记忆指令信号；「默认、必须、不能、总是、
 * 通常、always、must、prefer、avoid、never」这类普通叙述也高频出现的
 * 泛词一律不收录，避免技术对话里频繁误触发模型调用。
 *
 * 同理，纯需求变更 / 普通请求句式（「改成、改用、换用、优先、i want you to、
 * 使ってください、사용해줘」等）也不收录：它们在功能迭代对话里几乎每轮都会
 * 出现，命中后只会让模型白跑一趟、被诱导去记录功能细节。
 */
const MEMORY_TRIGGER_KEYWORDS: readonly string[] = [
  // ===== 简体中文 =====
  // 偏好 / 长期
  "以后",
  "后续",
  "往后",
  "今后",
  "从现在起",
  "从此",
  "每次",
  "一贯",
  "一律",
  // 希望 / 请求
  "我希望",
  "希望以后",
  "希望后续",
  "希望你以后",
  "麻烦以后",
  "请你以后",
  "请今后",
  // 禁止 / 调整
  "不要",
  "别用",
  "别写",
  "别再",
  "别总",
  "别加",
  "别把",
  "别给",
  "别动",
  "别改",
  "别问",
  "禁止",
  "不许",
  // 要求
  "记得",
  "记住",
  // 习惯 / 身份
  "我习惯",
  "我通常",
  "我喜欢",
  "我偏好",
  "我更倾向",
  "我一般",
  "我是",
  "我们这边",
  "我们的规范",
  "我们团队",
  // 工具 / 方式
  "请用",
  "优先用",
  "统一用",
  "统一使用",
  "只用",
  "用中文",
  "用英文",

  // ===== 繁體中文 =====
  "之後",
  "後續",
  "往後",
  "今後",
  "從現在起",
  "從此",
  "一貫",
  "我習慣",
  "我喜歡",
  "我偏好",
  "我更傾向",
  "我們這邊",
  "我們的規範",
  "我們團隊",
  "麻煩以後",
  "請你以後",
  "請今後",
  "別用",
  "別寫",
  "別再",
  "別總",
  "別加",
  "別把",
  "別給",
  "別動",
  "別改",
  "別問",
  "不許",
  "記得",
  "記住",
  "請用",
  "優先用",
  "統一用",
  "統一使用",
  "用中文",
  "用英文",

  // ===== English =====
  "from now on",
  "going forward",
  "in the future",
  "remember",
  "don't use",
  "stop using",
  "please don't",
  "keep in mind",
  "i like",
  "i prefer",
  "use chinese",
  "use english",

  // ===== 日本語 =====
  "これから",
  "今後",
  "以降",
  "毎回",
  "絶対に",
  "覚えて",
  "覚えておいて",
  "しないで",
  "やめて",
  "使わないで",
  "優先して",
  "私の好み",
  "私はいつも",
  "日本語で",
  "中国語で",
  "英語で",

  // ===== 한국어 =====
  "앞으로",
  "이후",
  "다음부터",
  "매번",
  "기억해",
  "기억해줘",
  "하지 마",
  "하지마",
  "쓰지 마",
  "사용하지 마",
  "제 취향",
  "내 취향",
  "한국어로",
  "중국어로",
  "영어로",

  // ===== Español =====
  "a partir de ahora",
  "de ahora en adelante",
  "recuerda",
  "no uses",
  "no hagas",
  "no escribas",
  "prohibido",
  "prefiero",
  "me gusta",
  "por favor usa",
  "usa siempre",
  "en español",
  "en chino",
  "en inglés",

  // ===== Русский =====
  "с этого момента",
  "впредь",
  "отныне",
  "запомни",
  "не используй",
  "не пиши",
  "не делай",
  "запрещено",
  "предпочитаю",
  "мне нравится",
  "пожалуйста, используй",
  "по-китайски",
  "по-русски",
  "по-английски",
  "нужно всегда",
];

/**
 * 匹配触发词前剥离代码块 / 行内代码：
 * 代码里的 `default` / `must` / 注释字样不应被当作用户偏好信号。
 */
function stripCodeForTrigger(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`\n]*`/g, " ");
}

/** 返回命中的关键词；未命中返回 null */
export function matchMemoryTrigger(text: string): string | null {
  if (!text) return null;
  const lower = stripCodeForTrigger(text).toLowerCase();
  if (!lower.trim()) return null;
  for (const keyword of MEMORY_TRIGGER_KEYWORDS) {
    if (lower.includes(keyword.toLowerCase())) return keyword;
  }
  return null;
}

interface MemoryArchivePromptInput {
  currentUser: string;
  currentAssistant: string;
  previousUser?: string;
  previousAssistant?: string;
  /** 当前回答者名称（数字员工名）；未传表示通用助手 */
  currentSpeaker?: string;
  /** 上一轮回答者名称；与当前不同时用于提醒模型不要错归主体 */
  previousSpeaker?: string;
  existing: ReadonlyArray<{ id: string; kind: MemoryKind; content: string }>;
  /** 会话绑定了工作区时传入：提示词同时归纳全局记忆与项目记忆 */
  project?: {
    name: string;
    cwd?: string;
    existing: ReadonlyArray<{ id: string; kind: MemoryKind; content: string }>;
  };
  /** 当前回答者是数字员工时传入：提示词同时归纳员工记忆 */
  employee?: {
    name: string;
    role?: string;
    existing: ReadonlyArray<{ id: string; kind: MemoryKind; content: string }>;
  };
}

const KIND_DESCRIPTIONS: Record<string, string> = {
  identity: "身份与背景：称呼、职业/领域背景、专业水平",
  communication: "沟通与表达：语言、语气、篇幅、结构、格式、术语偏好",
  collaboration: "协作方式：何时直接动手/先确认、歧义处理、进度汇报方式",
  feedback: "纠偏与红线：用户纠正过的做法、质量要求、明确禁止项",
  output:
    "产出与规范：跨项目、跨任务通用的文档/报告/代码/提交信息等产出风格与呈现要求（不限定于某个项目的专属工作场景）",
  environment: "环境与工具：系统/Shell、常用语言、包管理/命令默认值",
  other: "其他：无法归入以上分类但确属稳定通用的偏好",
};

/** 项目记忆分类说明（抽取维度 checklist） */
const PROJECT_KIND_DESCRIPTIONS: Record<string, string> = {
  convention:
    "项目约定：以后写代码 / 写文档 / 协作时要长期遵守的规则与习惯（分支策略、目录放置、命名、组件复用、错误处理、测试与提交规范）",
  output:
    "产出规范：本项目交付物（视频、演示、文档、设计稿等）长期稳定的形式、风格与呈现要求，包括被本项目专属任务场景限定的要求（如做宣传片时用动画讲清功能、不堆截图）",
  decision:
    "工程选型决策：长期影响开发方式的技术选型或架构决定及原因（如框架、状态管理、模块边界）；不记单次功能的设计结论或页面交互方案",
  pitfall: "踩坑与注意：容易反复踩到的错误、禁区、已知陷阱与规避方法",
  fact: "项目事实：稳定且无法从代码 / README / CLAUDE.md 直接看出的模块职责、入口、外部依赖或数据流",
  term: "领域术语：业务词在本项目中的含义与对应模块",
  other: "其他：无法归入以上分类、但属于本项目长期稳定可复用的规则或知识",
};

/** 员工记忆分类说明（抽取维度 checklist） */
const EMPLOYEE_KIND_DESCRIPTIONS: Record<string, string> = {
  preference: "偏好：该员工做事时稳定遵循的偏好",
  convention: "工作约定：该员工角色固定的做事规范（报告格式、步骤、输出要求等）",
  pitfall: "踩坑与注意：该员工容易出错的点与避免方式",
  fact: "角色事实：该员工的职责范围、能力边界与固定背景",
  other: "其他：无法归入以上分类、但属于该员工长期稳定可复用的规则或偏好",
};

/** 可复用判定：正例 / 反例（用于降低模型把功能细节写成记忆的概率） */
const REUSE_TEST_LINES: readonly string[] = [
  "可复用判定（先过这一关，再谈作用域和分类）：只有「下一个新会话里做新任务、写新代码 / 文档、或与人协作时，会再次被当作约束或默认做法来遵守」的内容才值得记录；",
  "   ✅ 应记（规则 / 偏好 / 约定）：如「日常开发在 dev 分支，不在 master 直接提交」「渲染层 UI 统一用 components/ui 封装组件」「文档不写死版本号」「回答先给结论」；",
  "   ❌ 不记（功能描述 / 业务细节 / 实现改动）：如「群头像由几张人物图片汇总展示」「群头部不显示头像宫格，只保留设置齿轮」「菜单栏展开范围 168-360px」「群会话权限固定为最高权限」「新增 group:turn 推送、删除 routing.ts」「@ 分派协议首字符必须是 @」；",
  "   ❌ 不记的原因：某个页面 / 按钮 / 文案 / 交互 / 参数现在长什么样、某条业务流程或协议怎么定、本次改动改了哪些文件或函数，已经在代码、设计文档和 git 历史里，下次不会作为通用规则复用；",
  "   ❌ 不记（单次任务要求）：只针对当前这一次任务的交付要求（如「这次宣传片最好不要用截图」），用户没有明确表示以后每次都要遵守时，不算长期偏好，不要自行泛化成「做某类事时都要……」的规则；",
];

/** 只属于全局记忆的分类（其余作用域没有；output 与项目记忆共享） */
const GLOBAL_ONLY_KINDS: ReadonlySet<string> = new Set(
  GLOBAL_MEMORY_KINDS.filter(
    (kind) =>
      kind !== "other" &&
      !(PROJECT_MEMORY_KINDS as readonly string[]).includes(kind),
  ),
);

/** 全局与项目共享的分类：缺少显式 scope 且存在项目时无法安全推断 */
const SHARED_GLOBAL_PROJECT_KINDS: ReadonlySet<string> = new Set(["output"]);

/** 只属于项目记忆的分类 */
const PROJECT_ONLY_KINDS: ReadonlySet<string> = new Set(["decision", "term"]);

/** 项目与员工共享的分类（含 other）：缺少显式 scope 且两者同时存在时无法安全推断 */
const SHARED_PROJECT_EMPLOYEE_KINDS: ReadonlySet<string> = new Set([
  "convention",
  "pitfall",
  "fact",
  "other",
]);

function existingMemoryLine(memory: {
  id: string;
  kind: MemoryKind;
  content: string;
}): string {
  return `- [${memory.id}] (${memory.kind}) ${memory.content}`;
}

/** 组装一次自动归档的完整 prompt */
export function buildMemoryArchivePrompt(
  input: MemoryArchivePromptInput,
): string {
  if (input.project || input.employee) {
    return buildScopedPrompt(input, input.project, input.employee);
  }

  const kindLines = GLOBAL_MEMORY_KINDS.map(
    (kind) => `- ${kind}：${KIND_DESCRIPTIONS[kind]}`,
  ).join("\n");

  const existingBlock =
    input.existing.length > 0
      ? input.existing.map(existingMemoryLine).join("\n")
      : "（暂无已有记忆）";

  const previousParts: string[] = [];
  if (input.previousUser?.trim()) {
    previousParts.push(`用户：${input.previousUser.trim()}`);
  }
  if (input.previousAssistant?.trim()) {
    previousParts.push(`助手：${input.previousAssistant.trim()}`);
  }
  const previousBlock =
    previousParts.length > 0
      ? previousParts.join("\n\n")
      : "（无上一轮对话）";

  return [
    "你是 Nova 的全局记忆整理助手。请从用户消息中归纳用户稳定、通用的长期偏好（规则、要求、纠偏），并与已有记忆去重。",
    "",
    `## 分类（kind 必须从以下 ${GLOBAL_MEMORY_KINDS.length} 个值中选择）`,
    kindLines,
    "",
    "## 当前已有的全局记忆（供语义对比）",
    existingBlock,
    "",
    "## 上一轮问答（仅用于消歧指代，不作为新信号来源）",
    previousBlock,
    "",
    "## 本轮问答（核心依据）",
    `用户：${input.currentUser.trim()}`,
    "",
    `助手：${input.currentAssistant.trim() || "（无回复）"}`,
    "",
    "## 判定规则",
    "1. 只记录用户消息中明确表达、且对所有回答者 / 所有项目 / 所有任务类型都成立的稳定偏好或纠偏反馈；只针对本次任务的一次性要求（如「这次最好别用截图」）不算；如果偏好带有特定项目或任务场景限定（如「做宣传片时」「写公众号文章时」），而当前会话没有绑定对应工作区，也不要记成全局记忆，直接跳过；助手回复只用于理解上下文，不作为记忆来源；",
    "2. 不记：密钥/密码/Token、个人敏感信息、一次性任务状态、临时上下文、项目/代码库专属事实、项目或任务场景专属的产出要求、产品功能规格与界面细节（页面/按钮/文案/交互/具体参数）、本次改动的实现方案、助手自己说的话；",
    "3. 如果本轮没有值得记录的偏好，返回 {\"ops\": []}，不要硬凑；",
    "4. 一条记忆只表达一个原子偏好，用与用户本轮消息相同的语言写一句完整的话，不超过 200 字；",
    "5. 归纳候选偏好后，先判断分类，再与【当前已有的全局记忆】中**同一分类**的条目做语义对比（不是字面匹配，而是意思是否相同）：",
    "   - 没有语义等价的条目 → op=\"add\"，targetId 填 \"\"；",
    "   - 同一个偏好但新表述更准确 / 更完整 → op=\"update\"，targetId 填对应已有条目 id；",
    "   - 同一个偏好的不同侧面可以整合成一句更完整的表述 → op=\"merge\"，targetId 填对应已有条目 id；",
    "   - 已有等价内容，或候选只是重复 → op=\"skip\"，targetId 填对应已有条目 id（没有则填 \"\"）；",
    "6. 不得把不同主题的偏好合并成一条；不得用新候选替换语义不同的已有条目；",
    "7. importance 取 1-5（5 最重要）；confidence 取 0-1；reason 用一句话说明本次决策理由。",
    "",
    "## 输出",
    "只输出一个符合给定 JSON Schema 的对象：{\"ops\": [...]}，不要输出任何额外文字。",
  ].join("\n");
}

/** 会话绑定工作区 / 员工：一次归纳同时产出全局与项目 / 员工记忆 */
function buildScopedPrompt(
  input: MemoryArchivePromptInput,
  project: MemoryArchivePromptInput["project"],
  employee: MemoryArchivePromptInput["employee"],
): string {
  const globalKindLines = GLOBAL_MEMORY_KINDS.map(
    (kind) => `- ${kind}：${KIND_DESCRIPTIONS[kind]}`,
  ).join("\n");
  const projectKindLines = PROJECT_MEMORY_KINDS.map(
    (kind) => `- ${kind}：${PROJECT_KIND_DESCRIPTIONS[kind]}`,
  ).join("\n");
  const employeeKindLines = EMPLOYEE_MEMORY_KINDS.map(
    (kind) => `- ${kind}：${EMPLOYEE_KIND_DESCRIPTIONS[kind]}`,
  ).join("\n");

  const existingBlock = (
    memories: ReadonlyArray<{ id: string; kind: MemoryKind; content: string }>,
    emptyText: string,
  ) =>
    memories.length > 0
      ? memories.map(existingMemoryLine).join("\n")
      : emptyText;

  const previousParts: string[] = [];
  if (input.previousUser?.trim()) {
    previousParts.push(`用户：${input.previousUser.trim()}`);
  }
  if (input.previousAssistant?.trim()) {
    const label = input.previousSpeaker
      ? `助手（${input.previousSpeaker}）`
      : "助手";
    previousParts.push(`${label}：${input.previousAssistant.trim()}`);
  }
  if (
    input.previousSpeaker &&
    input.previousSpeaker !== input.currentSpeaker
  ) {
    previousParts.push(
      `上一轮由「${input.previousSpeaker}」回答，仅用于消歧指代，不要把上一轮的要求归到当前回答者名下。`,
    );
  }
  const previousSection =
    previousParts.length > 0
      ? previousParts.join("\n\n")
      : "（无上一轮对话）";

  const currentAssistantLabel = input.currentSpeaker
    ? `助手（${input.currentSpeaker}）`
    : "助手";

  const scopeLines = [
    "- global：对所有回答者、所有项目、所有任务类型都成立的用户偏好或纠偏反馈（如称呼、语气、通用沟通方式、跨项目通用的写作原则）；",
    ...(project
      ? [
          "- project：只对当前项目成立、对未来在该项目的会话有复用价值的事实、约定、产出规范、决策、踩坑或术语（含只属于本项目的任务场景限定要求）；",
        ]
      : []),
    ...(employee
      ? [
          "- employee：只对当前数字员工成立、对未来与该员工的会话有复用价值的工作约定、偏好、踩坑或角色事实（不包含用户本人的通用偏好）；",
        ]
      : []),
  ];
  const scopeCount = scopeLines.length;

  const intro =
    project && employee
      ? "你是 Nova 的记忆整理助手。请从用户消息中同时归纳三类长期记忆——全局记忆（跨项目生效的用户偏好）、项目记忆（只对当前项目成立、可复用的规则与知识）与员工记忆（只对当前数字员工成立、可复用的长期工作约定与偏好），并分别与已有记忆去重。只记规则 / 偏好 / 约定，不记功能描述、业务细节和本次代码改动。"
      : employee
        ? "你是 Nova 的记忆整理助手。请从用户消息中同时归纳两类长期记忆——全局记忆（跨项目生效的用户偏好）与员工记忆（只对当前数字员工成立、可复用的长期工作约定与偏好），并分别与已有记忆去重。只记规则 / 偏好 / 约定，不记功能描述、业务细节和本次代码改动。"
        : "你是 Nova 的记忆整理助手。请从用户消息中同时归纳两类长期记忆——全局记忆（跨项目生效的用户偏好）与项目记忆（只对当前项目成立、可复用的规则与知识），并分别与已有记忆去重。只记规则 / 偏好 / 约定，不记功能描述、业务细节和本次代码改动。";

  // 规则编号用自增计数器分配，避免按作用域组合手工推算导致重复 / 乱序
  let ruleNo = 1;
  const numbered = (text: string) => `${ruleNo++}. ${text}`;
  const ruleLines: string[] = [
    numbered(
      `先判作用域，再归纳内容：每条候选必须先确定 scope（${scopeLines
        .map((line) => line.split("：")[0].replace("- ", ""))
        .join(" / ")} ${scopeCount === 3 ? "三选一" : "二选一"}），不得把同一条内容同时写入多个作用域；`,
    ),
    "   判断依据是内容指向的主体，而不是当前回答者是谁：",
    "   - 换一个当前项目之外的任何项目、换一位回答者、换一类任务仍然成立 → global；",
  ];
  if (project) {
    ruleLines.push(
      "   - 只在当前项目 / 工作区成立（本仓库目录约定、技术决策、踩坑、术语，以及本项目的产出规范：做某类交付物时的形式、风格、呈现要求）→ project；",
    );
    ruleLines.push(
      "   - 偏好带有任务场景限定（如「做宣传片时」「写公众号文章时」「用某框架时」），且该场景属于当前项目的工作范围 → project；不要因为「别的项目也可能做同类任务」就判为 global；",
    );
  }
  if (employee) {
    ruleLines.push(
      "   - 只对当前数字员工这个角色成立（该员工固定的做事规范、输出格式要求、职责边界）→ employee；",
    );
    ruleLines.push(
      "   - 注意：用户对当前员工提出的通用偏好（如称呼、语气、所有回答者都适用的格式）仍属于 global，不能因为当前回答者是员工就判给 employee；",
    );
  }
  ruleLines.push("   - 拿不准归属或都不成立 → 跳过该条，不要硬记；");
  ruleLines.push(numbered(REUSE_TEST_LINES[0]));
  ruleLines.push(...REUSE_TEST_LINES.slice(1));
  ruleLines.push(
    numbered(
      "全局记忆只记录对所有回答者、所有项目、所有任务类型都成立的稳定偏好或纠偏反馈；不记：密钥/密码/Token、个人敏感信息、一次性任务状态、临时上下文、只针对本次任务的一次性要求、助手自己说的话" +
        (project
          ? "、项目/代码库专属事实与项目专属产出规范（属于 project；带任务场景限定的产出要求若该场景只属于当前项目也归 project）"
          : "") +
        (employee ? "、只对该员工成立的要求（属于 employee）" : "") +
        "；",
    ),
  );
  if (project) {
    ruleLines.push(
      numbered(
        "项目记忆只记录当前项目长期稳定、可复用的规则、约定、工程选型、产出规范或踩坑；不记：产品功能规格与界面细节（某页面/按钮/图标/文案/交互长什么样、具体数值参数）、业务逻辑与协议细节（某功能的流程规则、次数上限、角色分工）、本次改动的实现方案（增删了哪些文件/函数/接口/事件、数据结构变化）、仓库 README/CLAUDE.md/配置文件里已能直接看到的事实、一次性的任务进度/计划/待办、工具输出原文、大段代码、报错堆栈、密钥、跨项目通用的用户个人偏好（属于 global，如称呼、语气、通用沟通方式）" +
          (employee ? "、员工角色专属要求（属于 employee）" : "") +
          "、助手自己说的话；",
      ),
    );
  }
  if (employee) {
    ruleLines.push(
      numbered(
        "员工记忆只记录当前数字员工长期稳定的工作约定、偏好、踩坑与角色事实；不记：该员工的系统提示词 / 人设里已经写明的固定设定、与具体任务绑定的业务细节和功能实现改动、一次性的任务进度/计划/待办、密钥、用户个人偏好（属于 global）" +
          (project ? "、项目专属知识（属于 project）" : "") +
          "、助手自己说的话；",
      ),
    );
  }
  ruleLines.push(
    numbered(
      "只提取用户在消息中明确表达的长期要求 / 偏好；助手回复仅用于理解上下文，不作为记忆来源，不要把助手总结的设计方案或实现细节写成记忆；",
    ),
  );
  ruleLines.push(
    numbered(`如果本轮没有值得记录的内容，返回 {"ops": []}，不要硬凑；`),
  );
  ruleLines.push(
    numbered(
      "一条记忆只表达一个原子事实或偏好，用与用户本轮消息相同的语言写一句完整的话，不超过 200 字；",
    ),
  );
  ruleLines.push(
    numbered(
      "归纳候选后，先确定 scope，再分别与对应作用域的已有记忆中同一 scope、同一分类的条目做语义对比（不是字面匹配，而是意思是否相同）：",
    ),
  );
  ruleLines.push('   - 没有语义等价的条目 → op="add"，targetId 填 ""；');
  ruleLines.push(
    '   - 同一个偏好/事实但新表述更准确 / 更完整 → op="update"，targetId 填对应已有条目 id；',
  );
  ruleLines.push(
    '   - 同一个偏好/事实的不同侧面可以整合成一句更完整的表述 → op="merge"，targetId 填对应已有条目 id；',
  );
  ruleLines.push(
    '   - 已有等价内容，或候选只是重复 → op="skip"，targetId 填对应已有条目 id（没有则填 ""）；',
  );
  ruleLines.push(
    numbered(
      "不得把不同主题合并成一条；不得用新候选替换语义不同的已有条目；targetId 必须来自与 scope 相同的已有记忆列表；",
    ),
  );
  ruleLines.push(
    numbered(
      "importance 取 1-5（5 最重要）；confidence 取 0-1；reason 用一句话说明本次决策理由。",
    ),
  );

  const sections: string[] = [intro, ""];
  sections.push(`## 作用域（scope 必须从以下 ${scopeCount} 个值中选择）`);
  sections.push(...scopeLines);
  sections.push("");
  if (project) {
    sections.push("## 当前项目");
    sections.push(
      project.cwd
        ? `名称：${project.name}（工作目录：${project.cwd}）`
        : `名称：${project.name}`,
    );
    sections.push("");
  }
  if (employee) {
    sections.push("## 当前数字员工");
    sections.push(
      employee.role
        ? `名称：${employee.name}（角色：${employee.role}）`
        : `名称：${employee.name}`,
    );
    if (input.currentSpeaker) {
      sections.push(`当前回答者：${input.currentSpeaker}`);
    }
    sections.push("");
  }
  sections.push(
    `## 全局记忆分类（scope=global 时 kind 必须从以下 ${GLOBAL_MEMORY_KINDS.length} 个值中选择）`,
  );
  sections.push(globalKindLines);
  sections.push("");
  if (project) {
    sections.push(
      `## 项目记忆分类（scope=project 时 kind 必须从以下 ${PROJECT_MEMORY_KINDS.length} 个值中选择）`,
    );
    sections.push(projectKindLines);
    sections.push("");
  }
  if (employee) {
    sections.push(
      `## 员工记忆分类（scope=employee 时 kind 必须从以下 ${EMPLOYEE_MEMORY_KINDS.length} 个值中选择）`,
    );
    sections.push(employeeKindLines);
    sections.push("");
  }
  sections.push("## 当前已有的全局记忆（供语义对比）");
  sections.push(existingBlock(input.existing, "（暂无已有记忆）"));
  sections.push("");
  if (project) {
    sections.push("## 当前已有的项目记忆（供语义对比）");
    sections.push(existingBlock(project.existing, "（暂无已有项目记忆）"));
    sections.push("");
  }
  if (employee) {
    sections.push("## 当前已有的员工记忆（供语义对比）");
    sections.push(existingBlock(employee.existing, "（暂无已有员工记忆）"));
    sections.push("");
  }
  sections.push("## 上一轮问答（仅用于消歧指代，不作为新信号来源）");
  sections.push(previousSection);
  sections.push("");
  sections.push("## 本轮问答（核心依据：用户消息）");
  sections.push(`用户：${input.currentUser.trim()}`);
  sections.push("");
  sections.push(
    `${currentAssistantLabel}：${input.currentAssistant.trim() || "（无回复）"}`,
  );
  sections.push("");
  sections.push("## 判定规则");
  sections.push(...ruleLines);
  sections.push("");
  sections.push("## 输出");
  sections.push(
    '只输出一个符合给定 JSON Schema 的对象：{"ops": [...]}，不要输出任何额外文字。',
  );
  return sections.join("\n");
}

export const MEMORY_ARCHIVE_SCHEMA = {
  type: "object",
  properties: {
    ops: {
      type: "array",
      description: "本次归纳产生的记忆操作，每条候选记忆一个 op",
      items: {
        type: "object",
        properties: {
          op: {
            type: "string",
            enum: ["add", "update", "merge", "skip"],
          },
          scope: {
            type: "string",
            enum: ["global", "project", "employee"],
            description:
              "记忆作用域：global=全局记忆，project=项目记忆（仅会话绑定工作区时可用），employee=员工记忆（仅当前回答者是数字员工时可用）；必须显式给出",
          },
          targetId: {
            type: "string",
            description: "update / merge / skip 时对应的已有记忆 id；add 时为空字符串",
          },
          kind: {
            type: "string",
            enum: Array.from(
              new Set<string>([
                ...GLOBAL_MEMORY_KINDS,
                ...PROJECT_MEMORY_KINDS,
                ...EMPLOYEE_MEMORY_KINDS,
              ]),
            ),
            description: "记忆分类（需与 scope 允许的分类匹配）",
          },
          content: {
            type: "string",
            description: "单条原子事实或偏好，≤200 字；skip 时可留空",
          },
          importance: {
            type: "integer",
            minimum: 1,
            maximum: 5,
          },
          confidence: {
            type: "number",
            minimum: 0,
            maximum: 1,
          },
          reason: {
            type: "string",
            description: "本次决策理由",
          },
        },
        required: ["op"],
        additionalProperties: false,
      },
    },
  },
  required: ["ops"],
  additionalProperties: false,
} as const;

type MemoryArchiveOpName = "add" | "update" | "merge" | "skip";

export interface MemoryArchiveOp {
  op: MemoryArchiveOpName;
  scope?: unknown;
  targetId: string | null;
  kind: unknown;
  content: unknown;
  importance: unknown;
  confidence: unknown;
  reason: string;
}

const VALID_OPS = new Set<MemoryArchiveOpName>([
  "add",
  "update",
  "merge",
  "skip",
]);

function toText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * 解析模型返回（JSON 文本，可能带代码块围栏或夹带少量说明）。
 * 解析失败抛错，由调用方记录失败任务；单条 op 形状问题由宿主校验逐条跳过。
 */
export function parseMemoryArchiveOps(raw: string): MemoryArchiveOp[] {
  let text = (raw ?? "").trim();
  if (!text) throw new Error("memory archive: empty response");

  const fence = text.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  if (fence) text = fence[1].trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end <= start) {
      throw new Error("memory archive: response is not JSON");
    }
    parsed = JSON.parse(text.slice(start, end + 1));
  }

  const opsRaw = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object"
      ? (parsed as { ops?: unknown }).ops
      : undefined;
  if (!Array.isArray(opsRaw)) {
    throw new Error("memory archive: missing ops array");
  }

  const ops: MemoryArchiveOp[] = [];
  for (const item of opsRaw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const op = toText(record.op) as MemoryArchiveOpName;
    if (!VALID_OPS.has(op)) continue;
    const target = toText(record.targetId).trim();
    ops.push({
      op,
      scope: record.scope,
      targetId: target ? target : null,
      kind: record.kind,
      content: record.content,
      importance: record.importance,
      confidence: record.confidence,
      reason: toText(record.reason).trim(),
    });
  }
  return ops;
}

/** 归档时当前会话可用的作用域上下文 */
interface MemoryArchiveScopeContext {
  hasProject: boolean;
  hasEmployee: boolean;
}

/**
 * 归一化模型给出的 op 作用域：
 * - 显式 global / project / employee 优先；不可用的作用域丢弃返回 null；
 * - 缺省或非法值按 kind 推断：
 *   - 全局独有分类 → global；员工独有分类（preference）→ employee；
 *   - 全局与项目共享分类（output）在有项目时无法安全推断 → null（要求模型显式给
 *     scope）；无项目时归 global；
 *   - 项目独有分类（decision / term）→ project（无项目无员工时退回 global）；
 *   - 项目与员工共享分类（convention / pitfall / fact）在项目、员工都存在时
 *     无法安全推断 → null（要求模型显式给 scope）；只存在其一时归到对应作用域；
 *   - 其他兜底 → global。
 */
export function resolveMemoryArchiveScope(
  op: Pick<MemoryArchiveOp, "scope" | "kind">,
  context: MemoryArchiveScopeContext,
): "global" | "project" | "employee" | null {
  const raw = typeof op.scope === "string" ? op.scope.trim().toLowerCase() : "";
  if (raw === "global") return "global";
  if (raw === "project") return context.hasProject ? "project" : null;
  if (raw === "employee") return context.hasEmployee ? "employee" : null;

  const kind = typeof op.kind === "string" ? op.kind : "";
  if (GLOBAL_ONLY_KINDS.has(kind)) return "global";
  if (kind === "preference") return context.hasEmployee ? "employee" : null;
  if (SHARED_GLOBAL_PROJECT_KINDS.has(kind)) {
    return context.hasProject ? null : "global";
  }
  if (PROJECT_ONLY_KINDS.has(kind)) {
    if (context.hasProject) return "project";
    return context.hasEmployee ? null : "global";
  }
  if (SHARED_PROJECT_EMPLOYEE_KINDS.has(kind)) {
    if (context.hasProject && context.hasEmployee) return null;
    if (context.hasProject) return "project";
    if (context.hasEmployee) return "employee";
    return "global";
  }
  return "global";
}

/** 从项目信息中提取可用于识别「提到了当前项目」的文本片段 */
function projectReferenceTokens(project: { name: string; cwd?: string }): string[] {
  const tokens = new Set<string>();
  const name = project.name?.trim().toLowerCase();
  if (name && name.length >= 2) tokens.add(name);
  const cwd = project.cwd?.trim();
  if (cwd) {
    const base = cwd
      .replace(/[\\/]+$/, "")
      .split(/[\\/]/)
      .pop()
      ?.trim()
      .toLowerCase();
    if (base && base.length >= 2) tokens.add(base);
  }
  return [...tokens];
}

/**
 * 宿主兜底：会话绑定了工作区时，内容里明确提到当前项目名 / 工作目录名的
 * 「全局」新增条目明显属于当前项目，改判为项目作用域（分类不在项目白名单时
 * 归为 other，避免被宿主校验静默丢弃）。无需改判时返回 null。
 *
 * 只改判 add：update / merge 带着明确的全局 targetId，改判作用域后目标
 * 与计划写入的作用域不一致，会被 planActions 当作失效目标静默跳过，
 * 导致模型明确要做的更新丢失；这类操作保持全局作用域继续更新原记忆。
 */
export function rerouteGlobalOpToProject(
  op: MemoryArchiveOp,
  project: { name: string; cwd?: string },
): MemoryArchiveOp | null {
  if (op.op !== "add") return null;
  const content =
    typeof op.content === "string" ? op.content.toLowerCase() : "";
  if (!content) return null;
  const tokens = projectReferenceTokens(project);
  if (tokens.length === 0) return null;
  if (!tokens.some((token) => content.includes(token))) return null;
  return {
    ...op,
    scope: "project",
    kind: isMemoryKindForScope("project", op.kind) ? op.kind : "other",
  };
}
