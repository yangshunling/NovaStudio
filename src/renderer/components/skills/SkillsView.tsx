/**
 * 技能资产页
 *
 * 只展示 Claude 全局技能（~/.claude/skills）：
 * - 技能可导入、编辑、删除；
 * - 详情左侧列出技能目录下的全部文件，右侧默认渲染预览（Markdown / 代码高亮），
 *   点「编辑」进入文本域编辑，保存时直接写回该文件。
 */

import { useEffect, useMemo, useRef, useState, } from "react";
import {
  AlertTriangle, ChevronRight, Eye, FileText, Folder, FolderOpen, Pencil, Save, ShieldAlert, Sparkles, Trash2, Upload, Users } from "lucide-react";
import { ipc } from "../../lib/ipc";
import { isSameText, normalizeNewlines, toMessage } from "../../lib/utils";
import { useAssetCatalog, useSkillsStore } from "../../stores/assets";
import { useFilteredList } from "../../hooks/useFilteredList";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import { useUnsavedGuard } from "../../lib/unsaved-guard";
import { countUsage } from "../../stores/employees";
import { useEmployeesCatalog } from "../../hooks/useEmployeesCatalog";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import {
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerFooter,
  DrawerHeader,
} from "../ui/Drawer";
import { Button } from "../ui/Button";
import { RefreshButton } from "../ui/RefreshButton";
import { Spinner } from "../ui/Spinner";
import {
  EmptyState,
  ErrorState,
  FilterEmpty,
  LoadingState,
} from "../ui/EmptyState";
import { SkeletonCardGrid } from "../ui/Skeleton";
import { Page, PageBody, PageHeader } from "../ui/Page";
import { SearchInput } from "../ui/SearchInput";
import { Tooltip } from "../ui/Tooltip";
import { StatusDot } from "../ui/StatusDot";
import {
  CARD_DESCRIPTION,
  CARD_META,
  CARD_SHELL,
  CARD_TITLE,
  cardIconTile,
  CARD_GRID_CLASS,
} from "../ui/cardStyles";
import { formatAssetTime, Meta, Tag } from "../asset/AssetUi";
import { CodeTextarea } from "../asset/EditorUi";
import { CodeView } from "../ui/CodeView";
import { MarkdownRenderer } from "../ui/MarkdownRenderer";
import { isMarkdownFile } from "@shared/file-kinds";
import { languageForFile } from "@shared/code-language";
import type {
  DigitalEmployee,
  FileEntry,
  SkillAsset,
  SkillFileDocument,
  SkillImportKind,
} from "@shared/types";


// ============================================================================
// 页面
// ============================================================================

export function SkillsView() {
  const t = useT();
  const { employees } = useEmployeesCatalog();
  // 技能目录在启动时已扫描过一次，切换页面直接读缓存
  const { items: skills, loading, error, reload } =
    useAssetCatalog(useSkillsStore);
  const [query, setQuery] = useState("");
  const [importing, setImporting] = useState<SkillImportKind | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  const usageCount = useMemo(
    () => countUsage(employees, (employee) => employee.skills),
    [employees],
  );

  const filtered = useFilteredList(skills, query, (skill) => [
    skill.name,
    skill.slug,
    skill.description,
  ]);

  const active = skills.find((skill) => skill.id === activeId) ?? null;

  const handleImport = async (kind: SkillImportKind) => {
    if (importing) return;
    setImporting(kind);
    try {
      const result = await ipc.importSkills(kind);
      if (!result.ok) {
        toast.error(result.error ?? t("common.importFailed"), 5000);
        return;
      }
      // 用户取消时导入结果为空，不打扰
      if (result.imported.length === 0) return;
      toast.success(
        t("skills.imported", { count: result.imported.length }),
      );
      reload();
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setImporting(null);
    }
  };

  return (
    <Page>
      {/* 顶栏 */}
      <PageHeader
        title={t("skills.title")}
        count={skills.length}
        countSuffix={t("skills.countSuffix")}
        icon={<Sparkles className="h-4 w-4" />}
        actions={
          <>
            {skills.length > 0 && (
              <SearchInput
                widthClass="w-56"
                value={query}
                onChange={setQuery}
                placeholder={t("skills.searchPlaceholder")}
              />
            )}

            <RefreshButton
              loading={loading}
              label={t("skills.refresh")}
              onClick={reload}
            />

            <Button
              variant="primary"
              onClick={() => handleImport("directory")}
              disabled={importing !== null}
              icon={
                importing === "directory" ? (
                  <Spinner className="h-4 w-4" />
                ) : (
                  <Upload className="h-4 w-4" />
                )
              }
            >
              {t("skills.importButton")}
            </Button>
          </>
        }
      />

      {/* 列表 */}
      <PageBody>
          {loading && skills.length === 0 ? (
            <SkeletonCardGrid label={t("skills.scanning")} />
          ) : error && skills.length === 0 ? (
            <ErrorState message={error} onRetry={reload} />
          ) : skills.length === 0 ? (
            <EmptySkills
              onImport={() => void handleImport("directory")}
              importing={importing !== null}
            />
          ) : filtered.length === 0 ? (
            <FilterEmpty
              title={t("skills.filterEmpty", { query })}
              onClear={query ? () => setQuery("") : undefined}
            />
          ) : (
            <div className={CARD_GRID_CLASS}>
              {filtered.map((skill) => (
                <SkillCard
                  key={skill.id}
                  skill={skill}
                  usage={usageCount.get(skill.id) ?? 0}
                  onOpen={() => setActiveId(skill.id)}
                />
              ))}
            </div>
          )}
      </PageBody>

      {active && (
        <SkillDrawer
          skill={active}
          employees={employees}
          onClose={() => setActiveId(null)}
          onChanged={async () => reload()}
          onDeleted={() => {
            setActiveId(null);
            reload();
          }}
        />
      )}
    </Page>
  );
}

// ============================================================================
// 卡片
// ============================================================================

function SkillCard({
  skill,
  usage,
  onOpen,
}: {
  skill: SkillAsset;
  usage: number;
  onOpen: () => void;
}) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`${CARD_SHELL} border-l-2 border-l-accent/50`}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className={cardIconTile("accent")}>
          <Sparkles className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1 overflow-hidden">
          {/* 标题 + 目录名：slug 是唯一标识，放开目录里对得上 */}
          <h3 className={CARD_TITLE}>{skill.name}</h3>
          <p className="mt-0.5 truncate ui-type-code-sm text-text-muted">
            {skill.slug}
          </p>
        </div>
        <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-text-muted opacity-0 transition-opacity group-hover:opacity-100" />
      </div>

      <p className={`mt-2.5 ${CARD_DESCRIPTION}`}>
        {skill.description || t("common.noDescription")}
      </p>

      {/* 校验问题只放在 tooltip 里等于没提示：把第一条直接写在卡片上 */}
      {!skill.valid && skill.problems.length > 0 && (
        <p className="mt-1.5 line-clamp-1 rounded-md bg-error-bg px-2 py-1 ui-type-sub text-error">
          {skill.problems[0]}
        </p>
      )}

      <div className={CARD_META}>
        {skill.hasScripts && (
          <Tag
            icon={ShieldAlert}
            tone="warning"
            title={t("skills.hasScriptsTitle")}
          >
            {t("skills.hasScripts")}
          </Tag>
        )}
        {!skill.valid && (
          <Tag icon={AlertTriangle} tone="error" title={skill.problems.join("\n")}>
            {t("common.needAttention")}
          </Tag>
        )}
        {usage > 0 && (
          <Tag
            icon={Users}
            tone="success"
            title={t("skills.usageTitle")}
          >
            {t("common.employeeCount", { count: usage })}
          </Tag>
        )}
        <span className="ml-auto shrink-0 ui-type-sub tabular-nums text-text-muted">
          {t("skills.filesAndTime", {
            count: skill.fileCount,
            time: formatAssetTime(skill.updatedAt, locale),
          })}
        </span>
      </div>
    </button>
  );
}

// ============================================================================
// 详情抽屉
// ============================================================================

function SkillDrawer({
  skill,
  employees,
  onClose,
  onChanged,
  onDeleted,
}: {
  skill: SkillAsset;
  employees: DigitalEmployee[];
  onClose: () => void;
  onChanged: () => Promise<void>;
  onDeleted: () => void;
}) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const [files, setFiles] = useState<FileEntry[] | null>(null);
  const [filesError, setFilesError] = useState<string | null>(null);
  const [filesReloadKey, setFilesReloadKey] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [activePath, setActivePath] = useState<string | null>(null);
  const [document, setDocument] = useState<SkillFileDocument | null>(null);
  const [content, setContent] = useState("");
  const [loadingFile, setLoadingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** 默认预览模式；点「编辑」才进入文本域编辑 */
  const [editing, setEditing] = useState(false);
  /** 切换文件时保留未保存的编辑，避免一次误点丢掉内容 */
  const draftsRef = useRef<Record<string, string>>({});
  /**
   * 每个已加载文件的磁盘基线。
   *
   * 关闭抽屉时不能只看当前活动文件的 dirty：用户可能在 A 里改了内容、
   * 切到未修改的 B 再关闭。这里用基线判断「是否存在任意未保存草稿」。
   */
  const savedRef = useRef<Record<string, string>>({});

  // 技能目录 → 文件列表；默认展开全部目录并选中 SKILL.md
  useEffect(() => {
    let cancelled = false;
    setFiles(null);
    setFilesError(null);
    setExpanded(new Set());
    setActivePath(null);
    setDocument(null);
    setContent("");
    setFileError(null);
    draftsRef.current = {};
    savedRef.current = {};

    ipc
      .listSkillFiles(skill.id)
      .then((entries) => {
        if (cancelled) return;
        if (!entries) {
          setFiles([]);
          setFilesError(t("skills.notFound"));
          return;
        }
        const list = entries;
        setFiles(list);
        setExpanded(
          new Set(
            list
              .filter((entry) => entry.isDirectory)
              .map((entry) => entry.relativePath),
          ),
        );
        const filesOnly = list.filter((entry) => !entry.isDirectory);
        const preferred =
          filesOnly.find((entry) => entry.relativePath === "SKILL.md") ??
          filesOnly.find(
            (entry) => entry.name.toLowerCase() === "skill.md",
          ) ??
          filesOnly[0];
        setActivePath(preferred?.relativePath ?? null);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("[skills] listSkillFiles failed", err);
        const message = toMessage(err);
        setFiles([]);
        setFilesError(
          /no handler registered/i.test(message)
            ? t("skills.oldMain")
            : message,
        );
      });

    return () => {
      cancelled = true;
    };
  }, [skill.id, filesReloadKey]);

  // 切换文件后回到预览模式
  useEffect(() => {
    setEditing(false);
  }, [skill.id, activePath]);

  // 选中文件 → 读取内容（优先恢复未保存的草稿）
  useEffect(() => {
    if (!activePath) {
      setDocument(null);
      setContent("");
      setLoadingFile(false);
      return;
    }

    let cancelled = false;
    setLoadingFile(true);
    setDocument(null);
    setFileError(null);
    ipc
      .readSkillFile(skill.id, activePath)
      .then((doc) => {
        if (cancelled) return;
        const normalized = doc
          ? { ...doc, content: normalizeNewlines(doc.content) }
          : null;
        if (normalized) {
          savedRef.current[activePath] = normalized.content;
        }
        setDocument(normalized);
        setContent(
          draftsRef.current[activePath] ?? normalized?.content ?? "",
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setDocument(null);
        setFileError(toMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoadingFile(false);
      });

    return () => {
      cancelled = true;
    };
  }, [skill.id, activePath]);

  const usedBy = employees.filter((employee) =>
    employee.skills.some(
      (item) => item.enabled && item.assetId === skill.id,
    ),
  );

  const tree = useMemo(() => buildSkillTree(files ?? []), [files]);
  const dirty = document !== null && !isSameText(content, document.content);
  const canEdit = !!document && !document.binary && !document.truncated;

  /** 任意文件存在未保存草稿（不只是当前文件） */
  const unsavedDraftPaths = Object.keys(draftsRef.current).filter((path) => {
    const baseline = savedRef.current[path];
    return baseline === undefined || !isSameText(draftsRef.current[path], baseline);
  });

  // 切侧栏 / 关窗时走统一守卫，避免只提示抽屉关闭而漏掉页面切换与退出
  useUnsavedGuard({
    id: `skill-editor:${skill.id}`,
    label: t("skills.unsavedLabel", { name: skill.name }),
    dirty: dirty || unsavedDraftPaths.length > 0,
  });

  const handleContentChange = (value: string) => {
    setContent(value);
    if (activePath) draftsRef.current[activePath] = value;
  };

  const handleSave = async () => {
    if (saving || !document || !activePath || !canEdit) return;
    const path = activePath;
    /** 保存期间用户可能继续输入：以发起时的内容为准，新输入保留为草稿 */
    const snapshot = content;
    setSaving(true);
    try {
      const result = await ipc.writeSkillFile(skill.id, path, snapshot);
      if (!result.ok) {
        toast.error(result.error, 5000);
        return;
      }

      savedRef.current[path] = snapshot;
      // 保存期间没有新输入才清掉草稿；否则保留，让 dirty 继续为真
      if (draftsRef.current[path] === snapshot) {
        delete draftsRef.current[path];
      }
      setDocument((current) =>
        current && current.relativePath === path
          ? { ...current, content: snapshot }
          : current,
      );
      toast.success(t("skills.fileSaved", { path }));
      await onChanged();
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setSaving(false);
    }
  };

  // Ctrl/⌘+S 保存当前文件：与提示词 / 工作流编辑器保持一致的快捷键习惯。
  // 上层还有别的模态框（例如确认框）时不抢快捷键。
  const saveRef = useRef(handleSave);
  saveRef.current = handleSave;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() !== "s") return;
      if (
        window.document.querySelectorAll('[role="dialog"][aria-modal="true"]')
          .length > 1
      ) {
        return;
      }
      event.preventDefault();
      void saveRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleDelete = async () => {
    const confirmed = await confirmDialog({
      title: t("skills.deleteTitle", { name: skill.name }),
      message:
        usedBy.length > 0
          ? t("common.usedByDelete", { count: usedBy.length })
          : undefined,
      confirmLabel: t("common.delete"),
      tone: "danger",
    });
    if (!confirmed) return;

    try {
      const ok = await ipc.deleteSkill(skill.id);
      if (!ok) {
        toast.error(t("skills.deleteFailed"));
        return;
      }
      toast.success(t("skills.deleted"));
      onDeleted();
    } catch (err) {
      toast.error(toMessage(err));
    }
  };

  /**
   * 关闭前检查全部文件的草稿，而不是只看当前活动文件。
   * 用户可能在 A 里修改后切到未修改的 B 再关闭，此时闭包里的 dirty 为 false。
   */
  const requestClose = async () => {
    if (saving) {
      toast.info(t("common.savingWait"), 3000);
      return;
    }

    const dirtyPaths = Object.keys(draftsRef.current).filter((path) => {
      const baseline = savedRef.current[path];
      // 没有基线（读取失败/未加载）时保守视为脏
      if (baseline === undefined) return true;
      return !isSameText(draftsRef.current[path], baseline);
    });

    if (dirtyPaths.length === 0) {
      onClose();
      return;
    }

    const confirmed = await confirmDialog({
      title: t("common.discardTitle"),
      message:
        dirtyPaths.length === 1
          ? t("skills.discardOne", { path: dirtyPaths[0] })
          : t("skills.discardMany", { count: dirtyPaths.length }),
      confirmLabel: t("common.discardConfirm"),
      tone: "danger",
    });
    if (confirmed) onClose();
  };

  return (
    <Drawer
      onClose={onClose}
      requestClose={requestClose}
      ariaLabel={t("skills.drawerAria")}
      width="xl"
    >
      {/* 头部 */}
      <DrawerHeader>
        <Sparkles className="h-5 w-5 shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate ui-type-title text-text">
              {skill.name}
            </span>
          </div>
          <div className="truncate ui-type-note text-text-muted">{skill.slug}</div>
        </div>
        <DrawerCloseButton onClose={requestClose} />
      </DrawerHeader>

      <DrawerBody className="flex flex-col">
        {/* 顶部信息：目录 / 更新时间 / 文件数 / 使用情况 */}
        <div className="shrink-0 space-y-4">
          {skill.problems.length > 0 && (
            <div
              className={`rounded-lg border p-3 ${
                skill.valid
                  ? "border-border bg-surface-2"
                  : "border-error/40 bg-error-bg"
              }`}
            >
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    skill.valid ? "text-warning" : "text-error"
                  }`}
                />
                <ul className="space-y-0.5 ui-type-body text-text-secondary">
                  {skill.problems.map((problem) => (
                    <li key={problem}>{problem}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 ui-type-body">
            <Meta label={t("skills.meta.path")} value={skill.path} mono />
            <Meta
              label={t("skills.meta.updated")}
              value={formatAssetTime(skill.updatedAt, locale)}
            />
            <Meta
              label={t("skills.meta.files")}
              value={t("skills.fileCount", { count: skill.fileCount })}
            />
            <Meta
              label={t("skills.meta.usage")}
              value={
                usedBy.length > 0
                  ? usedBy
                      .map((employee) => employee.name)
                      .join(t("common.joiner"))
                  : t("common.unassigned")
              }
            />
          </div>
        </div>

        {/* 下半部分：左文件树，右文档内容 */}
        <div className="mt-4 flex min-h-0 flex-1 gap-3">
          {/* 左：技能目录下的全部文件 */}
          <aside className="flex w-52 shrink-0 flex-col overflow-hidden rounded-lg border border-border">
            <div className="flex shrink-0 items-center justify-between border-b border-border px-3 py-2">
              <span className="ui-type-label text-text-secondary">
                {t("skills.files")}
              </span>
              <span className="ui-type-code text-text-muted">
                {files ? files.filter((entry) => !entry.isDirectory).length : "—"}
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
              {files === null ? (
                <LoadingState size="compact" text={t("skills.readingDir")} />
              ) : filesError ? (
                <ErrorState
                  size="compact"
                  title={t("skills.readDirFailedTitle")}
                  message={filesError}
                  onRetry={() => setFilesReloadKey((value) => value + 1)}
                />
              ) : files.length === 0 ? (
                <p className="px-2 py-3 ui-type-note text-text-muted">
                  {t("skills.dirEmpty")}
                </p>
              ) : (
                <SkillFileTree
                  nodes={tree}
                  depth={0}
                  expanded={expanded}
                  activePath={activePath}
                  dirtyPaths={new Set(unsavedDraftPaths)}
                  onToggle={(path) =>
                    setExpanded((current) => {
                      const next = new Set(current);
                      if (next.has(path)) next.delete(path);
                      else next.add(path);
                      return next;
                    })
                  }
                  onSelect={setActivePath}
                />
              )}
            </div>
          </aside>

          {/* 右：当前文件内容（默认预览，点编辑进入文本域） */}
          <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-border">
            <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 ui-type-label text-text-secondary">
                <FileText className="h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0 flex-1 truncate ui-type-code">
                  {activePath ?? t("skills.noFileSelected")}
                </span>
              </div>
              {canEdit && (
                <div className="flex shrink-0 items-center gap-1.5">
                  {editing ? (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Eye className="h-3.5 w-3.5" />}
                        onClick={() => setEditing(false)}
                      >
                        {t("assets.kb.previewMode")}
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        loading={saving}
                        disabled={!dirty}
                        icon={<Save className="h-3.5 w-3.5" />}
                        onClick={() => void handleSave()}
                      >
                        {t("common.save")}
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Pencil className="h-3.5 w-3.5" />}
                      onClick={() => setEditing(true)}
                    >
                      {t("common.edit")}
                    </Button>
                  )}
                </div>
              )}
            </div>

            <div className="flex min-h-0 flex-1 flex-col p-2">
              {files === null ? (
                <LoadingState
                  size="compact"
                  className="flex-1"
                  text={t("skills.readingSkillDir")}
                />
              ) : filesError ? (
                <ErrorState
                  size="compact"
                  className="flex-1"
                  title={t("skills.readDirFailedTitle")}
                  message={filesError}
                  onRetry={() => setFilesReloadKey((value) => value + 1)}
                />
              ) : !activePath ? (
                <div className="flex flex-1 items-center justify-center rounded-lg border border-border bg-surface-2 p-4 ui-type-body text-text-muted">
                  {t("skills.noFilesInDir")}
                </div>
              ) : loadingFile ? (
                <LoadingState
                  size="compact"
                  className="flex-1"
                  text={t("skills.readingFile", { path: activePath })}
                />
              ) : document?.binary ? (
                <div className="flex flex-1 items-center justify-center rounded-lg border border-border bg-surface-2 p-4 ui-type-body text-text-muted">
                  {t("skills.binary")}
                </div>
              ) : document ? (
                <>
                  {document.truncated && (
                    <p className="mb-1.5 shrink-0 ui-type-note text-warning">
                      {t("skills.truncated")}
                    </p>
                  )}
                  {editing && canEdit ? (
                    <CodeTextarea
                      value={content}
                      onChange={handleContentChange}
                      minHeightClass="min-h-0"
                      className="rounded-xl"
                    />
                  ) : (
                    <div className="ui-well min-h-0 flex-1 overflow-auto rounded-xl border border-border/60 p-card">
                      {isMarkdownFile(activePath) ? (
                        <MarkdownRenderer content={content} />
                      ) : (
                        <CodeView
                          code={content}
                          language={languageForFile(activePath)}
                          className="min-h-full"
                        />
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-1 rounded-lg border border-border bg-surface-2 p-4 text-center ui-type-body text-text-muted">
                  <span>{t("skills.cannotRead")}</span>
                  {fileError && (
                    <span className="max-w-full break-words ui-type-sub text-error">
                      {fileError}
                    </span>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </DrawerBody>

      {/* 底部操作 */}
      <DrawerFooter>
        <Button
          size="sm"
          variant="dangerLink"
          onClick={handleDelete}
          icon={<Trash2 className="h-4 w-4" />}
        >
          {t("skills.deleteFromLibrary")}
        </Button>
        <Button
          size="sm"
          icon={<FolderOpen className="h-4 w-4" />}
          onClick={async () => {
            const ok = await ipc.revealSkill(skill.id);
            if (!ok) toast.error(t("skills.openDirFailed"));
          }}
        >
          {t("skills.openDir")}
        </Button>
      </DrawerFooter>
    </Drawer>
  );
}

// ============================================================================
// 文件树
// ============================================================================

interface SkillTreeNode extends FileEntry {
  children: SkillTreeNode[];
}

/** 把扁平的文件列表拼成目录树；父目录先于子项出现 */
function buildSkillTree(entries: FileEntry[]): SkillTreeNode[] {
  const nodes = new Map<string, SkillTreeNode>();
  const roots: SkillTreeNode[] = [];

  for (const entry of entries) {
    const node: SkillTreeNode = { ...entry, children: [] };
    nodes.set(entry.relativePath, node);

    const slash = entry.relativePath.lastIndexOf("/");
    const parentPath = slash > 0 ? entry.relativePath.slice(0, slash) : "";
    const parent = parentPath ? nodes.get(parentPath) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }

  const sort = (list: SkillTreeNode[]) => {
    list.sort((a, b) =>
      a.isDirectory === b.isDirectory
        ? a.name.localeCompare(b.name)
        : a.isDirectory
          ? -1
          : 1,
    );
    for (const node of list) sort(node.children);
  };
  sort(roots);
  return roots;
}

function SkillFileTree({
  nodes,
  depth,
  expanded,
  activePath,
  dirtyPaths,
  onToggle,
  onSelect,
}: {
  nodes: SkillTreeNode[];
  depth: number;
  expanded: Set<string>;
  activePath: string | null;
  dirtyPaths: Set<string>;
  onToggle: (path: string) => void;
  onSelect: (path: string) => void;
}) {
  const t = useT();
  return (
    <div role={depth === 0 ? "tree" : "group"} className="space-y-0.5">
      {nodes.map((node) => {
        const open = expanded.has(node.relativePath);
        const active = activePath === node.relativePath;
        const hasDraft = dirtyPaths.has(node.relativePath);
        return (
          <div key={node.relativePath}>
            <button
              type="button"
              role="treeitem"
              aria-level={depth + 1}
              aria-expanded={node.isDirectory ? open : undefined}
              aria-current={active ? "true" : undefined}
              aria-label={
                hasDraft ? t("skills.treeDirtyAria", { name: node.name }) : undefined
              }
              onClick={() =>
                node.isDirectory
                  ? onToggle(node.relativePath)
                  : onSelect(node.relativePath)
              }
              className={`ui-clickable flex min-h-7 w-full items-center gap-1 rounded-md pr-2 text-left ui-type-body transition-colors ${
                active
                  ? "bg-surface-active text-text"
                  : "text-text-secondary hover:bg-surface-hover hover:text-text"
              }`}
              style={{ paddingLeft: `calc(var(--c-space-inset) / 2 + ${depth} * 12px)` }}
            >
              {node.isDirectory ? (
                <>
                  <ChevronRight
                    className={`h-3 w-3 shrink-0 text-text-muted transition-transform ${
                      open ? "rotate-90" : ""
                    }`}
                  />
                  {open ? (
                    <FolderOpen className="h-3.5 w-3.5 shrink-0 text-accent" />
                  ) : (
                    <Folder className="h-3.5 w-3.5 shrink-0 text-accent" />
                  )}
                </>
              ) : (
                <FileText className="ml-4 h-3.5 w-3.5 shrink-0 text-text-muted" />
              )}
              <span className="min-w-0 flex-1 truncate">{node.name}</span>
              {hasDraft && (
                <Tooltip content={t("skills.treeDirtyTitle")}>
                  <span
                    role="img"
                    aria-label={t("skills.treeDirtyTitle")}
                    className="inline-flex shrink-0"
                  >
                    <StatusDot status="active" size="xs" />
                  </span>
                </Tooltip>
              )}
            </button>

            {node.isDirectory && open && node.children.length > 0 && (
              <SkillFileTree
                nodes={node.children}
                depth={depth + 1}
                expanded={expanded}
                activePath={activePath}
                dirtyPaths={dirtyPaths}
                onToggle={onToggle}
                onSelect={onSelect}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ============================================================================
// 小件
// ============================================================================

function EmptySkills({
  onImport,
  importing = false,
}: {
  onImport?: () => void;
  importing?: boolean;
}) {
  const t = useT();
  return (
    <EmptyState
      icon={<Sparkles />}
      title={t("skills.emptyTitle")}
      description={t("skills.emptyDesc")}
      action={
        onImport && (
          <Button
            variant="primary"
            onClick={onImport}
            loading={importing}
            icon={<Upload className="h-4 w-4" />}
          >
            {t("skills.import")}
          </Button>
        )
      }
    />
  );
}
