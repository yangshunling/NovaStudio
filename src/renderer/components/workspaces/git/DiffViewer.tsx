/**
 * Git 面板右侧的 diff 展示区：选中文件标题栏、空态 / 二进制态 / 加载态与 diff 渲染。
 */

import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type UIEvent,
} from "react";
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

/** 单行高度固定（与 `.ws-diff-body` 的 line-height: 22px 一致），便于按行窗口化 */
const DIFF_LINE_HEIGHT = 22;
/** 视口上下各多渲染的行数，减少快速滚动时露白 */
const DIFF_OVERSCAN = 24;
/** `.ws-diff-body` 的 py-2 上下内边距 */
const DIFF_PADDING_Y = 8;

interface DiffRow {
  kind: "add" | "del" | "context";
  oldLine: number | null;
  newLine: number | null;
  text: string;
}

const EMPTY_ROWS: DiffRow[] = [];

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

  /*
   * 先解析成渲染行，再按固定行高做窗口化：大 diff（上限 40 万字符，
   * 可能上万行）只挂载视口附近的行，避免一次创建数万个 DOM 节点。
   */
  const rows = useMemo<DiffRow[]>(() => {
    if (!diff) return EMPTY_ROWS;
    const lines = diff.split(/\r?\n/);
    // 新文件以换行结尾时会多出一个空元素，它不是实际的一行
    if (newFile && lines.length > 0 && lines[lines.length - 1] === "") {
      lines.pop();
    }
    if (newFile) {
      return lines.map((line, index) => ({
        kind: "add" as const,
        oldLine: null,
        newLine: index + 1,
        text: line || " ",
      }));
    }

    /*
     * 只有第一个 @@ 之前（文件头区）才识别 diff 元信息。
     * 进入 hunk 后 `---` / `+++` 也可能是正文（例如删除一行以 `--` 开头的代码
     * 在 diff 里显示为 `---...`），不能继续按前缀当文件头隐藏。
     */
    const result: DiffRow[] = [];
    let inHunk = false;
    let oldNo: number | null = null;
    let newNo: number | null = null;

    for (const line of lines) {
      if (line.startsWith("@@")) {
        inHunk = true;
        // hunk 头只用来重置后续行号，本身不展示
        const match = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
        if (match) {
          oldNo = Number(match[1]);
          newNo = Number(match[2]);
        }
        continue;
      }
      if (!inHunk) {
        if (isDiffMetaLine(line)) continue;
        // 文件头以外的首行（理论上不会出现）按上下文行处理
        result.push({ kind: "context", oldLine: oldNo, newLine: newNo, text: line || " " });
        continue;
      }
      // hunk 内只有 "\ No newline at end of file" 是标记，不是代码内容
      if (line.startsWith("\\")) continue;

      if (line.startsWith("+")) {
        result.push({
          kind: "add",
          oldLine: null,
          newLine: newNo,
          text: line || " ",
        });
        if (newNo !== null) newNo += 1;
      } else if (line.startsWith("-")) {
        result.push({
          kind: "del",
          oldLine: oldNo,
          newLine: null,
          text: line || " ",
        });
        if (oldNo !== null) oldNo += 1;
      } else {
        result.push({
          kind: "context",
          oldLine: oldNo,
          newLine: newNo,
          text: line || " ",
        });
        if (oldNo !== null) oldNo += 1;
        if (newNo !== null) newNo += 1;
      }
    }
    return result;
  }, [diff, newFile]);

  const added = useMemo(() => {
    if (newFile) return rows.length;
    let count = 0;
    for (const row of rows) if (row.kind === "add") count += 1;
    return count;
  }, [rows, newFile]);

  const removed = useMemo(() => {
    if (newFile) return 0;
    let count = 0;
    for (const row of rows) if (row.kind === "del") count += 1;
    return count;
  }, [rows, newFile]);

  const visibleCount = rows.length;

  const scrollRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const [viewport, setViewport] = useState({ scrollTop: 0, height: 800 });

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const measure = () => {
      const height = el.clientHeight;
      const scrollTop = el.scrollTop;
      setViewport((prev) =>
        prev.height === height && prev.scrollTop === scrollTop
          ? prev
          : { height, scrollTop },
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCount]);

  useEffect(
    () => () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    },
    [],
  );

  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    if (frameRef.current !== null) return;
    const target = event.currentTarget;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      const scrollTop = target.scrollTop;
      setViewport((prev) =>
        prev.scrollTop === scrollTop ? prev : { ...prev, scrollTop },
      );
    });
  };

  const totalHeight = visibleCount * DIFF_LINE_HEIGHT + DIFF_PADDING_Y * 2;
  const safeHeight = Math.max(viewport.height, 1);
  const maxScrollTop = Math.max(0, totalHeight - safeHeight);
  const clampedScrollTop = Math.min(Math.max(0, viewport.scrollTop), maxScrollTop);
  const startRow = Math.max(
    0,
    Math.floor(clampedScrollTop / DIFF_LINE_HEIGHT) - DIFF_OVERSCAN,
  );
  const endRow = Math.min(
    visibleCount,
    Math.ceil((clampedScrollTop + safeHeight) / DIFF_LINE_HEIGHT) + DIFF_OVERSCAN,
  );
  const visibleRows = rows.slice(startRow, endRow);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-border px-3 py-1.5">
        <span className="ws-diff-stat ws-diff-add">+{added}</span>
        <span className="ws-diff-stat ws-diff-del">-{removed}</span>
        <span className="ml-auto ui-type-sub ui-num text-text-muted">
          {t("workspaces.git.diffLines", { count: visibleCount })}
        </span>
      </div>
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-auto"
      >
        {visibleCount === 0 ? (
          <p className="m-0 px-3 py-2 ui-type-sub text-text-muted">
            {t("workspaces.git.diffMetaOnly")}
          </p>
        ) : (
          <pre
            className="ws-diff-body min-w-max py-2"
            style={{ height: totalHeight, position: "relative" }}
          >
            <div
              style={{
                position: "absolute",
                top: DIFF_PADDING_Y + startRow * DIFF_LINE_HEIGHT,
                left: 0,
                width: "max-content",
                minWidth: "100%",
              }}
            >
              {visibleRows.map((row, offset) => {
                const index = startRow + offset;
                return (
                  <div
                    key={index}
                    className="ws-diff-line"
                    data-kind={row.kind}
                    style={{
                      height: DIFF_LINE_HEIGHT,
                      lineHeight: `${DIFF_LINE_HEIGHT}px`,
                    }}
                  >
                    <span className="ws-diff-gutter" aria-hidden>
                      {/* 单列行号：优先新文件行号；删除行没有新行号，退回旧行号 */}
                      {row.newLine ?? row.oldLine ?? ""}
                    </span>
                    <span className="ws-diff-code">{row.text}</span>
                  </div>
                );
              })}
            </div>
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
