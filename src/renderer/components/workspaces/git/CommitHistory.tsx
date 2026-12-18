/**
 * Git 面板左侧的最近提交历史：提交图、悬浮信息卡与提交文件清单。
 */

import { memo, useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  ChevronRight,
  CircleDot,
  Cloud,
  GitBranch,
  Tag,
  type LucideIcon,
} from "lucide-react";
import type {
  GitBranchInfo,
  GitCommitFile,
  GitCommitSummary,
  GitStatusDetail,
} from "@shared/git";
import { clamp } from "@shared/math";
import { formatDateTime } from "@shared/time";
import { ipc } from "../../../lib/ipc";
import { timeAgo, toMessage } from "../../../lib/utils";
import { useT } from "../../../i18n";
import { Spinner } from "../../ui/Spinner";
import { GIT_STATUS_META } from "../gitUi";
import { parentPath } from "./pathSets";
import type { CommitFileSelection } from "./types";

interface CommitHistoryProps {
  projectId: string;
  commits: GitCommitSummary[];
  status: GitStatusDetail;
  branches: GitBranchInfo[];
  /** 当前正在预览的提交文件，用于高亮 */
  selected: CommitFileSelection | null;
  onSelectFile: (commit: GitCommitSummary, file: GitCommitFile) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}

export const CommitHistory = memo(function CommitHistory({
  projectId,
  commits,
  status,
  branches,
  selected,
  onSelectFile,
  collapsed,
  onToggleCollapsed,
}: CommitHistoryProps) {
  const t = useT();

  return (
    <section className={`ws-commits ${collapsed ? "" : "h-1/3"}`}>
      <button
        type="button"
        aria-expanded={!collapsed}
        onClick={onToggleCollapsed}
        className="ws-group-head shrink-0"
      >
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-text-muted transition-transform ${
            collapsed ? "-rotate-90" : ""
          }`}
        />
        <span className="ws-group-title">
          {t("workspaces.git.recentCommits")}
        </span>
        <span className="ws-counter">{commits.length}</span>
      </button>
      <div
        className={`min-h-0 flex-1 overflow-y-auto px-2 pb-2 ${
          collapsed ? "hidden" : ""
        }`}
      >
        {commits.length === 0 ? (
          <p className="my-0 px-1 py-2 ui-type-sub text-text-muted">
            {status.hasHead
              ? t("workspaces.git.noCommits")
              : t("workspaces.git.noFirstCommit")}
          </p>
        ) : (
          <CommitGraph
            projectId={projectId}
            commits={commits}
            ahead={status.ahead}
            branch={status.branch}
            branches={branches}
            selected={selected}
            onSelectFile={onSelectFile}
          />
        )}
      </div>
    </section>
  );
});

// ============================================================================
// 最近提交：Git Graph 风格
// ============================================================================

type CommitRefKind = "head" | "branch" | "remote" | "tag";

interface CommitRefBadge {
  label: string;
  kind: CommitRefKind;
}

const COMMIT_REF_BADGE: Record<CommitRefKind, { icon: LucideIcon }> = {
  head: { icon: CircleDot },
  branch: { icon: GitBranch },
  remote: { icon: Cloud },
  tag: { icon: Tag },
};

/** 竖线颜色跟着提交段走：未推送段用主色，已推送段用紫色 */
type GraphTone = "outgoing" | "pushed";

const GRAPH_TONE: Record<
  GraphTone,
  { line: string; dot: string; ring: string }
> = {
  outgoing: { line: "bg-accent", dot: "bg-accent", ring: "border-accent" },
  pushed: {
    line: "bg-agent-violet",
    dot: "bg-agent-violet",
    ring: "border-agent-violet",
  },
};

/** 提交行的悬浮信息卡：定位用视口坐标，经 portal 渲染，避免被列表裁切 */
interface CommitHoverState {
  commit: GitCommitSummary;
  tone: GraphTone;
  top: number;
  left: number;
}

/** 提交文件清单：按哈希懒加载，展开过的提交会缓存结果 */
type CommitFilesEntry =
  | { state: "loading" }
  | { state: "error"; error: string }
  | { state: "ready"; files: GitCommitFile[] };

function CommitGraph({
  projectId,
  commits,
  ahead,
  branch,
  branches,
  selected,
  onSelectFile,
}: {
  projectId: string;
  commits: GitCommitSummary[];
  /** 相对 upstream 领先的提交数；窗口内截断使用 */
  ahead: number;
  branch: string | null;
  branches: GitBranchInfo[];
  /** 当前正在预览的提交文件，用于高亮 */
  selected: CommitFileSelection | null;
  onSelectFile: (commit: GitCommitSummary, file: GitCommitFile) => void;
}) {
  const t = useT();
  const localBranches = new Set(branches.map((item) => item.name));
  const outgoing = clamp(ahead, 0, commits.length);
  const showOutgoing = outgoing > 0 && Boolean(branch);
  const rowCount = commits.length + (showOutgoing ? 1 : 0);

  const [hovered, setHovered] = useState<CommitHoverState | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** 展开的提交（哈希）与各自的文件清单缓存 */
  const [expandedHashes, setExpandedHashes] = useState<Set<string>>(
    () => new Set(),
  );
  const [commitFiles, setCommitFiles] = useState<
    Record<string, CommitFilesEntry>
  >({});
  /** 请求返回时确认工作区没被切走 */
  const projectIdRef = useRef(projectId);

  useEffect(() => {
    projectIdRef.current = projectId;
    setExpandedHashes(new Set());
    setCommitFiles({});
  }, [projectId]);

  const loadCommitFiles = useCallback((hash: string) => {
    const requestedProject = projectIdRef.current;
    setCommitFiles((current) => ({
      ...current,
      [hash]: { state: "loading" },
    }));

    ipc
      .listGitCommitFiles(requestedProject, hash)
      .then((files) => {
        if (projectIdRef.current !== requestedProject) return;
        setCommitFiles((current) => ({
          ...current,
          [hash]: { state: "ready", files },
        }));
      })
      .catch((err) => {
        if (projectIdRef.current !== requestedProject) return;
        setCommitFiles((current) => ({
          ...current,
          [hash]: { state: "error", error: toMessage(err) },
        }));
      });
  }, []);

  /** 点提交行展开 / 收起文件清单；首次展开时再请求 */
  const toggleCommit = (hash: string) => {
    setHovered(null);
    if (!expandedHashes.has(hash) && !commitFiles[hash]) {
      loadCommitFiles(hash);
    }
    setExpandedHashes((current) => {
      const next = new Set(current);
      if (next.has(hash)) next.delete(hash);
      else next.add(hash);
      return next;
    });
  };

  const cancelHide = () => {
    if (hideTimer.current !== null) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  };

  /** 留一点延迟：鼠标从提交行移进卡片时不会被立刻收起 */
  const scheduleHide = () => {
    cancelHide();
    hideTimer.current = setTimeout(() => setHovered(null), 140);
  };

  useEffect(() => {
    if (!hovered) return;
    const dismiss = () => setHovered(null);
    // 列表滚动 / 窗口缩放后固定定位会脱节，直接收起
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [hovered]);

  useEffect(
    () => () => {
      if (hideTimer.current !== null) clearTimeout(hideTimer.current);
    },
    [],
  );

  const showCard = (
    event: MouseEvent<HTMLDivElement>,
    commit: GitCommitSummary,
    tone: GraphTone,
  ) => {
    cancelHide();
    const rect = event.currentTarget.getBoundingClientRect();
    const width = 380;
    const height = 240;
    const gap = 12;
    let left = rect.right + gap;
    // 右侧放不下时翻到左边；顶部 / 底部都留出边距
    if (left + width > window.innerWidth - 12) {
      left = Math.max(12, rect.left - width - gap);
    }
    const top = Math.max(
      12,
      Math.min(rect.top - 8, window.innerHeight - height - 12),
    );
    setHovered({ commit, tone, top, left });
  };

  return (
    <div>
      {/* 未推送的提交聚合在「传出的更改」下，与已推送段用颜色区分 */}
      {showOutgoing && (
        <div className="relative flex h-7 items-center gap-1.5 pr-1">
          <GraphRail
            tone="outgoing"
            size="small"
            isFirst
            isLast={rowCount === 1}
          />
          <span className="shrink-0 ui-type-sub font-medium text-text-secondary">
            {t("workspaces.git.outgoingChanges")}
          </span>
          <span className="min-w-0 truncate ui-type-sub text-text-muted">
            {branch}
          </span>
        </div>
      )}

      {commits.map((commit, index) => {
        const isHead = index === 0;
        const tone: GraphTone = index < outgoing ? "outgoing" : "pushed";
        const badges = parseCommitRefs(commit.refs, localBranches);
        const rest = badges.slice(2);
        const expanded = expandedHashes.has(commit.hash);

        return (
          <div key={commit.hash}>
            <div
              className="ws-commit-item ui-cv-row"
              data-head={isHead}
              data-expanded={expanded}
              role="button"
              tabIndex={0}
              aria-expanded={expanded}
              onClick={() => toggleCommit(commit.hash)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  toggleCommit(commit.hash);
                }
              }}
              onMouseEnter={(event) => showCard(event, commit, tone)}
              onMouseLeave={scheduleHide}
            >
              <GraphRail
                tone={tone}
                head={isHead}
                isFirst={index === 0 && !showOutgoing}
                isLast={index === commits.length - 1}
              />
              <span className="ws-commit-subject">{commit.subject}</span>
              {badges.slice(0, 2).map((badge) => (
                <CommitRefChip
                  key={`${badge.kind}:${badge.label}`}
                  badge={badge}
                />
              ))}
              {rest.length > 0 && (
                <span className="ws-counter">+{rest.length}</span>
              )}
              <ChevronRight
                className={`h-3 w-3 shrink-0 text-text-muted transition-transform ${
                  expanded ? "rotate-90" : ""
                }`}
              />
            </div>

            {expanded && (
              <CommitFileList
                commit={commit}
                entry={commitFiles[commit.hash]}
                tone={tone}
                isLast={index === commits.length - 1}
                selectedPath={
                  selected?.hash === commit.hash
                    ? selected.relativePath
                    : null
                }
                onSelectFile={onSelectFile}
                onRetry={loadCommitFiles}
              />
            )}
          </div>
        );
      })}

      {hovered &&
        createPortal(
          <div
            className="ws-commit-card ui-dropdown-in"
            role="tooltip"
            style={{ top: hovered.top, left: hovered.left }}
            onMouseEnter={cancelHide}
            onMouseLeave={scheduleHide}
          >
            <div className="ws-commit-card-head">
              <span className="ws-commit-card-kicker" data-tone={hovered.tone}>
                <span className="ws-commit-card-dot" />
                {hovered.tone === "outgoing"
                  ? t("workspaces.git.unpushed")
                  : t("workspaces.git.pushedBadge")}
              </span>
            </div>
            <p className="ws-commit-card-subject">{hovered.commit.subject}</p>
            <div className="ws-commit-card-rows">
              <span className="ws-commit-card-label">
                {t("workspaces.git.authorLabel")}
              </span>
              <span className="ws-commit-card-value">
                {hovered.commit.author || "—"}
              </span>
              <span className="ws-commit-card-label">
                {t("workspaces.git.timeLabel")}
              </span>
              <span className="ws-commit-card-value">
                {timeAgo(hovered.commit.date)}
                <span className="ws-commit-card-abs">
                  {" · "}
                  {formatDateTime(hovered.commit.date)}
                </span>
              </span>
              <span className="ws-commit-card-label">
                {t("workspaces.git.hashLabel")}
              </span>
              <span className="ws-commit-card-value ws-commit-card-hash-value">
                {hovered.commit.hash}
              </span>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

/** 提交文件清单：加载中 / 失败 / 空 / 文件列表 */
const CommitFileList = memo(function CommitFileList({
  commit,
  entry,
  tone,
  isLast,
  selectedPath,
  onSelectFile,
  onRetry,
}: {
  commit: GitCommitSummary;
  entry: CommitFilesEntry | undefined;
  tone: GraphTone;
  /** 最老的提交下方没有连线 */
  isLast: boolean;
  /** 当前提交里正在预览的文件路径 */
  selectedPath: string | null;
  onSelectFile: (commit: GitCommitSummary, file: GitCommitFile) => void;
  onRetry: (hash: string) => void;
}) {
  const t = useT();
  return (
    <div className="ws-commit-files" data-tone={tone} data-last={isLast}>
      {!entry || entry.state === "loading" ? (
        <div className="ws-commit-files-state">
          <Spinner className="h-3 w-3" />
          {t("workspaces.git.loadingFiles")}
        </div>
      ) : entry.state === "error" ? (
        <div className="ws-commit-files-state">
          <span className="min-w-0 truncate text-error">{entry.error}</span>
          <button
            type="button"
            className="shrink-0 font-medium underline underline-offset-2"
            onClick={(event) => {
              event.stopPropagation();
              onRetry(commit.hash);
            }}
          >
            {t("common.retry")}
          </button>
        </div>
      ) : entry.files.length === 0 ? (
        <div className="ws-commit-files-state">
          {t("workspaces.git.noCommitFiles")}
        </div>
      ) : (
        entry.files.map((file) => {
          const meta = GIT_STATUS_META[file.status];
          const name = file.path.split("/").pop() ?? file.path;
          const parent = parentPath(file.path);
          const title = file.oldPath
            ? `${file.oldPath} → ${file.path}`
            : file.path;

          const active = selectedPath === file.path;

          return (
            <button
              key={file.path}
              type="button"
              className="ws-commit-file ui-cv-row"
              data-active={active}
              aria-pressed={active}
              title={t("workspaces.git.commitFileTitle", { title })}
              onClick={() => onSelectFile(commit, file)}
            >
              <span
                className="ws-status"
                data-status={file.status}
                title={t(meta.textKey)}
              >
                {meta.label}
              </span>
              <span className="ws-file-name">{name}</span>
              {parent && <span className="ws-file-path">{parent}</span>}
            </button>
          );
        })
      )}
    </div>
  );
});

/** 左侧竖线 + 圆点；首尾行把线裁到圆点，避免超出提交范围 */
function GraphRail({
  tone,
  head = false,
  isFirst = false,
  isLast = false,
  size = "normal",
}: {
  tone: GraphTone;
  /** HEAD 用空心圆点 */
  head?: boolean;
  isFirst?: boolean;
  isLast?: boolean;
  size?: "normal" | "small";
}) {
  const { line, dot, ring } = GRAPH_TONE[tone];
  const drawLine = !(isFirst && isLast);

  return (
    <span className="relative flex h-full w-5 shrink-0 items-center justify-center">
      {drawLine && (
        <span
          aria-hidden
          className={`absolute left-1/2 w-px -translate-x-1/2 ${line} ${
            isFirst
              ? "top-1/2 bottom-0"
              : isLast
                ? "top-0 bottom-1/2"
                : "inset-y-0"
          }`}
        />
      )}
      {head ? (
        <span
          className={`relative h-[13px] w-[13px] rounded-full border-2 bg-surface ${ring}`}
        />
      ) : (
        <span
          className={`relative rounded-full ${dot} ${
            size === "small" ? "h-[7px] w-[7px]" : "h-[11px] w-[11px]"
          }`}
        />
      )}
    </span>
  );
}

function CommitRefChip({ badge }: { badge: CommitRefBadge }) {
  const { icon: Icon } = COMMIT_REF_BADGE[badge.kind];

  return (
    <span className="ws-ref" data-kind={badge.kind}>
      <Icon className="h-3 w-3" />
      <span className="max-w-[92px] truncate">{badge.label}</span>
    </span>
  );
}

/** %D 的引用串 → 徽标；本地分支表用来区分「远端跟踪分支」和「带斜杠的本地分支」 */
function parseCommitRefs(
  refs: string[],
  localBranches: Set<string>,
): CommitRefBadge[] {
  const badges: CommitRefBadge[] = [];

  for (const raw of refs) {
    const ref = raw.trim();
    if (!ref) continue;

    if (ref.startsWith("HEAD -> ")) {
      badges.push({ label: ref.slice("HEAD -> ".length), kind: "head" });
      continue;
    }
    if (ref === "HEAD") {
      badges.push({ label: "HEAD", kind: "head" });
      continue;
    }
    if (ref.startsWith("tag: ")) {
      badges.push({ label: ref.slice("tag: ".length), kind: "tag" });
      continue;
    }
    // origin/HEAD 只是远端默认分支的别名，不单独展示
    if (ref.endsWith("/HEAD")) continue;

    const kind: CommitRefKind =
      localBranches.has(ref) || !ref.includes("/") ? "branch" : "remote";
    // 远端分支只显示分支名：云图标已经表明它来自远端
    const label =
      kind === "remote" ? ref.slice(ref.indexOf("/") + 1) : ref;

    badges.push({ label, kind });
  }

  return badges;
}
