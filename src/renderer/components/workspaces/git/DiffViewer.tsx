/**
 * Git 面板右侧的 diff 展示区：选中文件标题栏、空态 / 二进制态 / 加载态与 diff 渲染。
 */

import { memo } from "react";
import { AlertTriangle, CheckCircle2, GitBranch } from "lucide-react";
import { useT } from "../../../i18n";
import { Spinner } from "../../ui/Spinner";
import { WorkspaceEmptyState as GitEmptyState } from "../workspaceUi";
import type { SelectedFile } from "./types";

interface DiffViewerProps {
  selected: SelectedFile | null;
  /** 顶栏路径：提交文件带上短哈希，避免和工作区同名文件混淆 */
  selectionLabel: string | null;
  selectedDeleted: boolean;
  changes: number;
  onOpenFile: (relativePath: string) => void;
  diff: string;
  diffLoading: boolean;
  diffError: string | null;
  diffBinary: boolean;
  /** 未跟踪文件：diff 里存的是原文件内容，统一按新增行渲染 */
  diffNewFile: boolean;
  diffTruncated: boolean;
  hasDiff: boolean;
}

export function DiffViewer({
  selected,
  selectionLabel,
  selectedDeleted,
  changes,
  onOpenFile,
  diff,
  diffLoading,
  diffError,
  diffBinary,
  diffNewFile,
  diffTruncated,
  hasDiff,
}: DiffViewerProps) {
  const t = useT();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="ws-diff-head">
        <span className="ws-diff-path" title={selectionLabel ?? undefined}>
          {selectionLabel ?? t("workspaces.git.selectFileForDiff")}
        </span>
        {selected?.kind === "worktree" && !selectedDeleted && (
          <button
            type="button"
            className="ws-tool"
            onClick={() => onOpenFile(selected.relativePath)}
          >
            {t("workspaces.git.openFile")}
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {!selected ? (
          changes === 0 ? (
            <GitEmptyState
              icon={<CheckCircle2 className="h-5 w-5 text-success" />}
              title={t("workspaces.git.noChangesTitle")}
              description={t("workspaces.git.noChangesDesc")}
            />
          ) : (
            <GitEmptyState
              icon={<GitBranch className="h-5 w-5" />}
              title={t("workspaces.git.pickFileTitle")}
              description={t("workspaces.git.pickFileDesc")}
            />
          )
        ) : diffLoading ? (
          <div className="flex h-full items-center justify-center text-text-muted">
            <Spinner className="h-5 w-5" />
          </div>
        ) : diffError ? (
          <div className="m-3 rounded-md border border-error/25 bg-error-bg px-3 py-2 ui-type-note text-error">
            {diffError}
          </div>
        ) : diffBinary ? (
          <GitEmptyState
            icon={<AlertTriangle className="h-5 w-5 text-warning" />}
            title={t("workspaces.git.binaryTitle")}
            description={t("workspaces.git.binaryDesc")}
          />
        ) : !hasDiff ? (
          <GitEmptyState
            icon={<GitBranch className="h-5 w-5" />}
            title={t("workspaces.git.noDiffTitle")}
            description={t("workspaces.git.noDiffDesc")}
          />
        ) : (
          <DiffView
            diff={diff}
            newFile={diffNewFile}
            truncated={diffTruncated}
          />
        )}
      </div>
    </div>
  );
}

// ============================================================================
// Diff
// ============================================================================

/**
 * memo：diff 只随选中文件变化，但父组件（提交信息输入）每敲一个字都会
 * 重渲染。没有 memo 时，几千行 diff 的 split/filter 与逐行 VDOM diff
 * 会在每次击键时重跑，输入明显发涩。
 */
/**
 * diff 的文件级元信息行：`diff --git` / `index` / `---` / `+++` 以及
 * 模式、重命名、相似度等。单文件预览里这些是重复噪音，渲染时整行隐藏。
 */
const DIFF_META_PREFIXES = [
  "diff --git",
  "index ",
  "---",
  "+++",
  "\\",
  "old mode ",
  "new mode ",
  "new file mode ",
  "deleted file mode ",
  "similarity index ",
  "dissimilarity index ",
  "rename from ",
  "rename to ",
  "copy from ",
  "copy to ",
  "Binary files ",
];

function isDiffMetaLine(line: string): boolean {
  return DIFF_META_PREFIXES.some((prefix) => line.startsWith(prefix));
}

const DiffView = memo(function DiffView({
  diff,
  newFile = false,
  truncated = false,
}: {
  diff: string;
  /** 未跟踪文件：整份内容都按新增行渲染，不解析 diff 头 */
  newFile?: boolean;
  /** 文件读取被截断（仅未跟踪预览会出现） */
  truncated?: boolean;
}) {
  const t = useT();
  const lines = diff.split(/\r?\n/);
  // 新文件以换行结尾时会多出一个空元素，它不是实际的一行
  if (newFile && lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }

  /*
   * 逐行分类：只有第一个 @@ 之前（文件头区）才识别 diff 元信息。
   * 进入 hunk 后 `---` / `+++` 也可能是正文（例如删除一行以 `--` 开头的代码
   * 在 diff 里显示为 `---...`），不能继续按前缀当文件头隐藏。
   */
  type DiffLineKind = "meta" | "hunk" | "add" | "del" | "context";
  let inHunk = false;
  const lineKinds: DiffLineKind[] = lines.map((line) => {
    if (line.startsWith("@@")) {
      inHunk = true;
      return "hunk";
    }
    if (!inHunk) {
      return isDiffMetaLine(line) ? "meta" : "context";
    }
    // hunk 内只有 "\ No newline at end of file" 是标记，不是代码内容
    if (line.startsWith("\\")) return "meta";
    if (line.startsWith("+")) return "add";
    if (line.startsWith("-")) return "del";
    return "context";
  });

  const added = newFile
    ? lines.length
    : lineKinds.filter((kind) => kind === "add").length;
  const removed = newFile
    ? 0
    : lineKinds.filter((kind) => kind === "del").length;
  /** 实际会渲染的行数：文件头与 hunk 头都被隐藏，不计入 */
  const visibleCount = newFile
    ? lines.length
    : lineKinds.filter(
        (kind) => kind === "add" || kind === "del" || kind === "context",
      ).length;

  /** 当前 hunk 的旧 / 新行号；遇到 hunk 头时重置 */
  let oldNo: number | null = null;
  let newNo: number | null = null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-border px-3 py-1.5">
        <span className="ws-diff-stat ws-diff-add">+{added}</span>
        <span className="ws-diff-stat ws-diff-del">-{removed}</span>
        <span className="ml-auto ui-type-sub ui-num text-text-muted">
          {t("workspaces.git.diffLines", { count: visibleCount })}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {visibleCount === 0 ? (
          <p className="m-0 px-3 py-2 ui-type-sub text-text-muted">
            {t("workspaces.git.diffMetaOnly")}
          </p>
        ) : (
          <pre className="ws-diff-body min-w-max py-2">
            {lines.map((line, index) => {
              if (newFile) {
                return (
                  <div key={index} className="ws-diff-line" data-kind="add">
                    <span className="ws-diff-gutter" aria-hidden>
                      {index + 1}
                    </span>
                    <span className="ws-diff-code">{line || " "}</span>
                  </div>
                );
              }

              const classified = lineKinds[index];
              if (classified === "meta") {
                // 文件头信息单文件预览里没有意义，不渲染
                return null;
              }
              if (classified === "hunk") {
                // hunk 头只用来重置后续行号，本身不展示
                const match = line.match(
                  /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/,
                );
                if (match) {
                  oldNo = Number(match[1]);
                  newNo = Number(match[2]);
                }
                return null;
              }

              let kind = "context";
              let oldLine: number | null = null;
              let newLine: number | null = null;

              if (classified === "add") {
                kind = "add";
                newLine = newNo;
                if (newNo !== null) newNo += 1;
              } else if (classified === "del") {
                kind = "del";
                oldLine = oldNo;
                if (oldNo !== null) oldNo += 1;
              } else {
                oldLine = oldNo;
                newLine = newNo;
                if (oldNo !== null) oldNo += 1;
                if (newNo !== null) newNo += 1;
              }

              return (
                <div key={index} className="ws-diff-line" data-kind={kind}>
                  <span className="ws-diff-gutter" aria-hidden>
                    {/* 单列行号：优先新文件行号；删除行没有新行号，退回旧行号 */}
                    {newLine ?? oldLine ?? ""}
                  </span>
                  <span className="ws-diff-code">{line || " "}</span>
                </div>
              );
            })}
          </pre>
        )}
        {truncated && (
          <p className="m-0 border-t border-border px-3 py-2 ui-type-sub text-text-muted">
            {t("workspaces.git.diffTruncated")}
          </p>
        )}
      </div>
    </div>
  );
});
