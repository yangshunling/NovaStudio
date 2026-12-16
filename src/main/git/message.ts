/**
 * 根据暂存区差异自动生成 Git 提交信息。
 *
 * 职责拆分：
 * - Git 侧（本文件）：收集已暂存文件、diff 与最近提交风格，整理成 prompt
 * - Agent 侧（provider.complete）：一次性文本生成，不建会话、不开工具
 *
 * 只有已暂存的内容会被提交，因此这里也只把暂存区作为依据；
 * 未暂存 / 未跟踪的文件不参与生成。
 */

import { errorMessage } from "../../shared/error";
import {
  gitStatusText,
  type GitCommitMessageResult,
  type GitFileStatus,
} from "../../shared/git";
import { getMainLocale, t } from "../i18n";
import { resolveCompletionProvider } from "../agents/complete";
import { readLog, readStagedDiff, readStatusDetail } from "./detail";

/** 送进 prompt 的 diff 上限：再长也不会让摘要更准确，只是更贵更慢 */
const PROMPT_DIFF_LIMIT = 48_000;
/** 参考风格用的最近提交条数 */
const RECENT_COMMIT_LIMIT = 8;
/** 生成超时：小任务不应无限等待 */
const GENERATE_TIMEOUT_MS = 120_000;
/** 最终提交信息长度上限，防御模型输出整篇说明 */
const MAX_MESSAGE_CHARS = 1200;

/** 暂存文件 → prompt 里的单行描述 */
function describeFile(file: GitFileStatus): string {
  const status = file.indexStatus
    ? gitStatusText(file.indexStatus, getMainLocale())
    : t("workspaces.git.message.changeFallback");
  const renamed = file.originalPath
    ? `（原路径：${file.originalPath}）`
    : "";
  return `- ${status} ${file.relativePath}${renamed}`;
}

function buildPrompt(input: {
  files: string[];
  recent: string[];
  diff: string;
  truncated: boolean;
}): string {
  const sections = [
    "你是 Git 提交信息生成助手。请根据下面已暂存的代码变更，生成一条概括性的提交信息。",
    "",
    "要求：",
    "1. 只输出提交信息本身，不要解释、不要前缀、不要代码块标记、不要加引号。",
    "2. 第一行是摘要，使用祈使句，从功能层面概括这次改动做了什么；中文或英文均可，尽量与「最近提交」的语言和风格保持一致，不超过 50 个字符。",
    "3. 只讲大块的功能变化，不要展开实现细节：不要罗列文件、函数、变量、字段名或具体代码逻辑。",
    "4. 只有当改动跨多个互不相关的功能时，才在摘要后空一行，用「- 」列出大块改动，最多 3 条；单一功能不需要写正文。",
    "5. 只依据下面的文件列表与 diff，不要臆测未出现的改动。",
    "6. 不要调用任何工具，不要修改任何文件。",
  ];

  if (input.recent.length > 0) {
    sections.push(
      "",
      "## 最近提交（仅用于参考语言与风格）",
      ...input.recent.map((subject) => `- ${subject}`),
    );
  }

  sections.push("", "## 暂存文件", ...input.files, "", "## 变更 diff", "```diff");
  sections.push(input.diff);
  sections.push("```");
  if (input.truncated) {
    sections.push("", "（diff 过长已截断，请基于可见部分概括整体改动。）");
  }

  return sections.join("\n");
}

/**
 * 清理模型的输出：
 * - 整段被 ``` 包裹
 * - 「提交信息：」之类的前缀
 * - 整体成对的引号
 */
function sanitizeCommitMessage(raw: string): string {
  let text = raw.trim();
  if (!text) return "";

  const fenced = /^```[^\n]*\n([\s\S]*?)\n?```$/.exec(text);
  if (fenced) text = fenced[1].trim();

  text = text
    .replace(/^(提交信息|commit message|git commit message)\s*[:：]\s*/i, "")
    .trim();

  if (text.length >= 2) {
    const first = text[0];
    const last = text[text.length - 1];
    const paired =
      (first === '"' && last === '"') ||
      (first === "'" && last === "'") ||
      (first === "“" && last === "”");
    if (paired) text = text.slice(1, -1).trim();
  }

  return text.length > MAX_MESSAGE_CHARS
    ? text.slice(0, MAX_MESSAGE_CHARS).trimEnd()
    : text;
}

/** 根据暂存区差异生成提交信息；所有失败都收敛成 ok:false，不向 IPC 抛错 */
export async function generateCommitMessage(
  cwd: string,
): Promise<GitCommitMessageResult> {
  const status = await readStatusDetail(cwd);
  if (!status.available) {
    return {
      ok: false,
      error: status.error ?? t("workspaces.git.errors.statusReadFailed"),
    };
  }
  if (status.files.some((file) => file.conflicted)) {
    return { ok: false, error: t("workspaces.git.errors.unresolvedConflicts") };
  }

  const staged = status.files.filter(
    (file) => file.indexStatus !== null,
  );
  if (staged.length === 0) {
    return { ok: false, error: t("workspaces.git.errors.noStagedChanges") };
  }

  const diffResult = await readStagedDiff(cwd);
  if (!diffResult.ok) {
    return {
      ok: false,
      error:
        diffResult.error ?? t("workspaces.git.errors.stagedDiffReadFailed"),
    };
  }

  const truncated = diffResult.diff.length > PROMPT_DIFF_LIMIT;
  const diff = truncated
    ? `${diffResult.diff.slice(0, PROMPT_DIFF_LIMIT)}\n${t("workspaces.git.errors.promptTruncated")}`
    : diffResult.diff;

  const recent = (await readLog(cwd, RECENT_COMMIT_LIMIT))
    .map((commit) => commit.subject.trim())
    .filter(Boolean)
    .map((subject) =>
      subject.length > 100 ? `${subject.slice(0, 100)}…` : subject,
    );

  const prompt = buildPrompt({
    files: staged.map(describeFile),
    recent,
    diff,
    truncated,
  });

  try {
    const provider = resolveCompletionProvider(t("workspaces.git.message.providerName"));
    const raw = await provider.complete!({
      prompt,
      cwd,
      timeoutMs: GENERATE_TIMEOUT_MS,
    });
    const message = sanitizeCommitMessage(raw);
    if (!message) {
      return {
        ok: false,
        error: t("workspaces.git.errors.emptyCommitMessage"),
      };
    }
    return { ok: true, message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
