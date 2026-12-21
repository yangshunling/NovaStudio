/**
 * 项目文件只读预览
 *
 * 文本 / 代码 / SVG / 字幕使用 Shiki 或专用视图；Markdown、HTML、SVG 可以在
 * 「渲染 / 源码」之间切换（HTML 走沙箱 iframe）。图片、PDF、音视频统一通过
 * nova-preview:// 从磁盘流式读取；字体交给 FontFace；未知二进制显示十六进制。
 *
 * Office（Word / Excel / PPT）与 PDF 交给 file-viewer：它在主进程提供的
 * 独立同源页面里运行（见 OfficeViewer.tsx），失败时 PDF 回落到 Chromium 内置
 * 查看器、Office 回落到系统默认程序。
 */

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ExternalLink,
  Eye,
  FileCode2,
  FolderOpen,
  Pencil,
  RotateCw,
  X,
} from "lucide-react";
import type {
  FilePreview as FilePreviewData,
} from "@shared/types";
import { ipc } from "../../lib/ipc";
import { useSkin } from "../../hooks/useTheme";
import { useThrottledValue } from "../../hooks/useThrottledValue";
import {
  formatBytes,
  isSameText,
  normalizeNewlines,
  stripPreTag,
  toMessage,
} from "../../lib/utils";
import { previewUrl } from "../../lib/preview-url";
import { StreamingMarkdown } from "../ui/MarkdownRenderer";
import { FontPreview, HexPreview, SubtitlePreview } from "./PreviewExtras";
import { OfficeViewer } from "./OfficeViewer";
import { subtitleFormatOf, srtToVtt } from "../../lib/subtitles";
import { Button } from "../ui/Button";
import { FileTypeIcon } from "../ui/FileTypeIcon";
import { IconButton } from "../ui/IconButton";
import { TextButton } from "../ui/TextButton";
import { PageHeader } from "../ui/Page";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import type { FileTab } from "../../stores/fileViewer";
import { Spinner } from "../ui/Spinner";
import { toast } from "../../stores/toast";
import {
  forgetFileTab,
  registerFileTabSaver,
  resolveFileChanges,
  setFileTabDirty,
} from "../../lib/file-dirty";
import {
  clearWatchSource,
  setWatchSource,
  subscribeWorkspaceChanges,
} from "../../lib/file-watch";
import {
  clearFileDraft,
  readFileDraft,
  writeFileDraft,
} from "../../lib/file-draft-cache";
import { CodeTextarea, EditorBar } from "../asset/EditorUi";
import { useT } from "../../i18n";

/** 可以在 Nova 内编辑的预览类型：都带有完整文本内容 */
const EDITABLE_KINDS = new Set<FilePreviewData["kind"]>([
  "text",
  "markdown",
  "html",
  "svg",
  "subtitle",
]);

/** 编辑态共用的「工具栏 + 代码文本域」：单栏与分屏左右两侧使用同一份结构 */
function FileEditorPane({
  saving,
  disabled,
  saveError,
  onSave,
  draft,
  onChange,
}: {
  saving: boolean;
  disabled: boolean;
  saveError: string | null;
  onSave: () => void;
  draft: string;
  onChange: (value: string) => void;
}) {
  const t = useT();
  return (
    <>
      <EditorBar
        label={
          <>
            {t("workspaces.filePreview.editContent")}
            <span className="ui-type-note font-normal text-text-muted">
              {t("workspaces.filePreview.ctrlSSave")}
            </span>
          </>
        }
        saving={saving}
        disabled={disabled}
        error={saveError}
        onSave={onSave}
      />
      <CodeTextarea
        value={draft}
        onChange={onChange}
        minHeightClass="min-h-[240px]"
      />
    </>
  );
}

export function FilePreview({
  tab,
  onClose,
}: {
  tab: FileTab;
  /** 传入时在标题栏末尾展示关闭按钮 */
  onClose?: () => void;
}) {
  const t = useT();
  /** 根节点：判断当前预览是否可见（切到别的标签 / 页面时只是隐藏） */
  const rootRef = useRef<HTMLElement>(null);
  const [file, setFile] = useState<FilePreviewData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  /** Markdown / HTML / SVG 的渲染、源码、分屏切换；切换文件时重置为渲染 */
  const [documentMode, setDocumentMode] = useState<
    "preview" | "source" | "split"
  >("preview");
  const [externalError, setExternalError] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState(false);
  const [imageError, setImageError] = useState(false);
  /** 磁盘上的文件已在外部被修改（编辑期间由文件监听发现，或重新挂载恢复草稿时发现） */
  const [externalChanged, setExternalChanged] = useState(false);
  /** 最近一次保存因外部变更被主进程拒绝（冲突） */
  const [saveConflict, setSaveConflict] = useState(false);
  const [subtitleTrackUrl, setSubtitleTrackUrl] = useState<string | null>(null);

  /** 编辑态：draft 是当前草稿，savedContent 是最近一次保存 / 读取的内容 */
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [savedContent, setSavedContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** 已为哪个标签载入正文：切换标签时避免把旧草稿写给新标签 */
  const [loadedTabId, setLoadedTabId] = useState<string | null>(null);
  /** 保存基线 mtime：只随读取 / 成功保存 / 重新加载更新，外部修改不会更新它 */
  const [baseMtimeMs, setBaseMtimeMs] = useState<number | undefined>(undefined);

  const editable = Boolean(
    file && !file.truncated && file.content !== undefined && EDITABLE_KINDS.has(file.kind),
  );
  const documentKind =
    file &&
    (file.kind === "markdown" || file.kind === "html" || file.kind === "svg")
      ? file.kind
      : null;
  const dirty = editing && !isSameText(draft, savedContent);
  /*
   * 实时预览（编辑态预览 / 分屏）按 300ms 节流：
   * Markdown 整篇重解析、HTML iframe 重载、SVG data URL 重建都不该跟着
   * 每次按键执行；输入框本身仍是即时的。
   */
  const previewDraft = useThrottledValue(draft, 300);

  /**
   * 标签栏切换 / 关闭前读取；只在编辑态有改动时登记。
   * 卸载时按暂存草稿判断：草稿仍在（组件被切走）就保持登记，显式放弃 /
   * 关闭时缓存已被清除，不会留下「假未保存」。
   */
  useEffect(() => {
    setFileTabDirty(tab.id, dirty, tab.name);
    return () => {
      const cached = readFileDraft(tab.id);
      setFileTabDirty(
        tab.id,
        Boolean(
          cached?.editing && !isSameText(cached.draft, cached.savedContent),
        ),
        tab.name,
      );
    };
  }, [tab.id, dirty, tab.name]);

  /**
   * 草稿暂存：组件因切换标签卸载后，回到该标签仍能接着编辑。
   * 正文尚未载入时不动缓存，避免在读取前把上一个标签的草稿清掉。
   */
  useEffect(() => {
    if (loadedTabId !== tab.id) return;
    if (editing) {
      writeFileDraft(tab.id, {
        draft,
        savedContent,
        editing,
        projectId: tab.projectId,
        relativePath: tab.relativePath,
        name: tab.name,
        baseMtimeMs: file?.mtimeMs,
      });
    } else {
      clearFileDraft(tab.id);
    }
  }, [
    tab.id,
    tab.projectId,
    tab.relativePath,
    tab.name,
    loadedTabId,
    editing,
    draft,
    savedContent,
    file?.mtimeMs,
  ]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setExternalError(null);
    setMediaError(false);
    setImageError(false);
    setExternalChanged(false);
    setSaveConflict(false);
    setDocumentMode("preview");
    setEditing(false);
    setSaving(false);
    setSaveError(null);
    setLoadedTabId(null);
    setBaseMtimeMs(undefined);

    ipc
      .readFile(tab.projectId, tab.relativePath)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setFile(null);
          setError(result.error);
          return;
        }
        setFile(result.file);
        // 草稿统一用 LF：<textarea> 本来就会把 CRLF 归一化，
        // 先统一可以让「改回原样」正确判定为无改动
        const content = normalizeNewlines(result.file.content ?? "");
        const cached = readFileDraft(tab.id);
        const editableFile =
          EDITABLE_KINDS.has(result.file.kind) && !result.file.truncated;
        if (cached && editableFile && cached.editing) {
          /*
           * 恢复内存草稿。若磁盘内容已经偏离草稿基线（其他工具改过文件），
           * 不再静默丢弃草稿，而是保留草稿并提示冲突，由用户选择重新加载
           * 还是覆盖保存。
           */
          setDraft(cached.draft);
          setSavedContent(cached.savedContent);
          // 恢复编辑草稿时直接进入源码视图，避免落在预览态看起来像没进入编辑
          if (
            result.file.kind === "markdown" ||
            result.file.kind === "html" ||
            result.file.kind === "svg"
          ) {
            setDocumentMode("source");
          }
          setEditing(true);
          setBaseMtimeMs(cached.baseMtimeMs ?? result.file.mtimeMs);
          if (!isSameText(cached.savedContent, content)) {
            setExternalChanged(true);
            setSaveConflict(true);
          }
        } else {
          clearFileDraft(tab.id);
          setDraft(content);
          setSavedContent(content);
          setBaseMtimeMs(result.file.mtimeMs);
        }
        setLoadedTabId(tab.id);
      })
      .catch((err) => {
        if (cancelled) return;
        setFile(null);
        setError(String(err));
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tab.id, tab.projectId, tab.relativePath, reloadKey]);

  /*
   * 视频同名字幕自动挂载：
   * - .vtt 可以原样作为 <track>；
   * - .srt 先拉下来转成 WebVTT，再用 Blob URL 交给 <track>。
   */
  useEffect(() => {
    setSubtitleTrackUrl(null);
    if (file?.kind !== "video" || !file.subtitlePath) return;

    const url = previewUrl(tab.projectId, file.subtitlePath);
    if (file.subtitleKind === "vtt") {
      setSubtitleTrackUrl(url);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.text();
      })
      .then((text) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(
          new Blob([srtToVtt(text)], { type: "text/vtt" }),
        );
        setSubtitleTrackUrl(objectUrl);
      })
      .catch(() => {
        // 字幕加载失败不影响视频本身
        if (!cancelled) setSubtitleTrackUrl(null);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file, tab.projectId]);

  const openExternal = async () => {
    setExternalError(null);
    const result = await ipc.openFileExternal(tab.projectId, tab.relativePath);
    if (!result.ok) {
      setExternalError(
        result.error ?? t("workspaces.filePreview.openExternalFailed"),
      );
    }
  };

  const revealInFolder = async () => {
    setExternalError(null);
    const result = await ipc.revealFile(tab.projectId, tab.relativePath);
    if (!result.ok) {
      setExternalError(
        result.error ?? t("workspaces.filePreview.revealFailed"),
      );
    }
  };

  /**
   * 监听当前文件所在目录：编辑期间发现外部修改时只提示、不覆盖草稿；
   * 非编辑态则原位刷新预览内容。
   */
  useEffect(() => {
    const slash = tab.relativePath.lastIndexOf("/");
    const dir = slash >= 0 ? tab.relativePath.slice(0, slash) : "";
    const source = `file-preview:${tab.id}`;
    setWatchSource(tab.projectId, source, [dir]);
    let cancelled = false;
    const off = subscribeWorkspaceChanges(tab.projectId, (dirs) => {
      if (dirs.length > 0 && !dirs.includes(dir) && !dirs.includes("")) return;
      void ipc
        .readFile(tab.projectId, tab.relativePath)
        .then((result) => {
          if (cancelled || !result.ok) return;
          const content = normalizeNewlines(result.file.content ?? "");
          if (editing) {
            if (!isSameText(content, savedContent)) setExternalChanged(true);
          } else {
            setFile(result.file);
            setBaseMtimeMs(result.file.mtimeMs);
          }
        })
        .catch(() => {
          // 文件可能刚被删除：保留当前视图，等待用户手动刷新
        });
    });
    return () => {
      cancelled = true;
      off();
      clearWatchSource(tab.projectId, source);
    };
  }, [tab.id, tab.projectId, tab.relativePath, editing, savedContent]);

  /** 放弃本地草稿并从磁盘重新读取（外部修改冲突时的显式选择） */
  const reloadFromDisk = async () => {
    try {
      const result = await ipc.readFile(tab.projectId, tab.relativePath);
      if (!result.ok) {
        toast.error(result.error, 5000);
        return;
      }
      const content = normalizeNewlines(result.file.content ?? "");
      setFile(result.file);
      setDraft(content);
      setSavedContent(content);
      setBaseMtimeMs(result.file.mtimeMs);
      setEditing(false);
      setExternalChanged(false);
      setSaveConflict(false);
      setSaveError(null);
      setExternalError(null);
      forgetFileTab(tab.id);
      clearFileDraft(tab.id);
      toast.success(t("workspaces.filePreview.reloadedDisk"));
    } catch (err) {
      toast.error(toMessage(err), 5000);
    }
  };

  const startEditing = () => {
    const content = normalizeNewlines(file?.content ?? "");
    setDraft(content);
    setSavedContent(content);
    setSaveError(null);
    setExternalChanged(false);
    setSaveConflict(false);
    // 文档类预览（Markdown / HTML / SVG）进入编辑即展示源码文本域；
    // 若沿用「预览」模式，编辑态只会渲染草稿预览，看起来像点了没反应。
    if (documentKind) setDocumentMode("source");
    setEditing(true);
  };

  /** 退出编辑 / 关闭预览 / 切换标签前：有未保存修改时三态确认（保存 / 不保存 / 取消） */
  const confirmDiscard = async (): Promise<boolean> => {
    if (!dirty) return true;
    return resolveFileChanges([tab.id]);
  };

  const exitEditing = async () => {
    if (!(await confirmDiscard())) return;
    setEditing(false);
    setSaveError(null);
    setExternalChanged(false);
    setSaveConflict(false);
  };

  /**
   * 保存草稿；返回是否成功（关窗「保存并退出」依赖这个结果）。
   * force=true 表示用户已确认覆盖外部修改；否则带基线 mtime，冲突时拒绝覆盖。
   */
  const handleSave = async (force = false): Promise<boolean> => {
    if (!file || !editing || file.truncated || saving) return false;
    if (!dirty) return true;
    setSaving(true);
    setSaveError(null);
    try {
      const result = await ipc.writeFile(
        tab.projectId,
        tab.relativePath,
        draft,
        force ? undefined : baseMtimeMs,
      );
      if (!result.ok) {
        setSaveError(result.error);
        if (result.conflict) {
          setSaveConflict(true);
          setExternalChanged(true);
        }
        toast.error(result.error, 6000);
        return false;
      }
      setSavedContent(draft);
      setBaseMtimeMs(result.mtimeMs);
      setSaveConflict(false);
      setExternalChanged(false);
      setExternalError(null);
      setFile({
        ...file,
        content: draft,
        size: new TextEncoder().encode(draft).byteLength,
        truncated: false,
        mtimeMs: result.mtimeMs,
      });
      toast.success(t("workspaces.filePreview.saved", { name: file.name }));
      return true;
    } catch (err) {
      const message = toMessage(err);
      setSaveError(message);
      toast.error(message, 5000);
      return false;
    } finally {
      setSaving(false);
    }
  };

  /**
   * 关窗确认里的「保存并退出」：通过 ref 始终指向最新的保存逻辑，
   * 避免因为状态闭包保存到旧草稿。
   */
  const saveRef = useRef(() => handleSave(false));
  saveRef.current = () => handleSave(false);

  useEffect(() => {
    if (!dirty) {
      registerFileTabSaver(tab.id, null);
      return;
    }
    registerFileTabSaver(tab.id, () => saveRef.current());
    return () => registerFileTabSaver(tab.id, null);
  }, [tab.id, dirty]);

  // Ctrl/Cmd+S：编辑页挂载期间在 window 级监听，焦点不在编辑区也能保存；
  // 弹窗打开时不抢按键，避免在确认框里误触发保存。
  useEffect(() => {
    if (!editing || loadedTabId !== tab.id) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() !== "s") return;
      if (event.altKey || event.shiftKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      // 文件预览标签切走后只是隐藏，不能在别的页面里继续抢 Ctrl+S
      if (!rootRef.current || rootRef.current.offsetParent === null) return;
      event.preventDefault();
      event.stopPropagation();
      void saveRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, loadedTabId, tab.id]);

  const requestClose = async () => {
    if (!(await confirmDiscard())) return;
    onClose?.();
  };

  return (
    <main
      ref={rootRef}
      className="relative flex h-full min-h-0 flex-col overflow-hidden"
    >
      <PageHeader
        icon={<FileTypeIcon name={tab.name} size={17} />}
        title={tab.name}
        hue="blue"
        subtitle={tab.relativePath}
        actions={
          <>
            {file && (
              <span className="mr-1 ui-type-note text-text-muted">
                {formatBytes(file.size)}
                {file.truncated ? t("workspaces.filePreview.truncatedSuffix") : ""}
              </span>
            )}
            {editing ? (
              <>
                <span className="mr-1 ui-type-note text-text-muted">
                  {saving
                    ? t("workspaces.filePreview.saving")
                    : dirty
                      ? t("workspaces.filePreview.unsaved")
                      : t("workspaces.filePreview.savedState")}
                </span>
                <Button size="sm" className="mr-1" onClick={exitEditing}>
                  {t("workspaces.filePreview.exitEdit")}
                </Button>
              </>
            ) : editable ? (
              <Button
                size="sm"
                icon={<Pencil className="h-3.5 w-3.5" />}
                className="mr-1"
                onClick={startEditing}
              >
                {t("common.edit")}
              </Button>
            ) : null}
            {documentKind && (
              <SegmentedTabs
                size="sm"
                value={documentMode}
                onChange={(value) =>
                  setDocumentMode(value as "preview" | "source" | "split")
                }
                className="mr-1"
                options={
                  editing
                    ? [
                        {
                          id: "source",
                          label: <FileCode2 className="h-3.5 w-3.5" />,
                          title: t("workspaces.filePreview.editSource"),
                        },
                        {
                          id: "preview",
                          label: <Eye className="h-3.5 w-3.5" />,
                          title: t("workspaces.filePreview.previewDraft"),
                        },
                        {
                          id: "split",
                          label: t("workspaces.filePreview.split"),
                          title: t("workspaces.filePreview.splitTitle"),
                        },
                      ]
                    : [
                        {
                          id: "preview",
                          label: <Eye className="h-3.5 w-3.5" />,
                          title: t(
                            documentKind === "html"
                              ? "workspaces.filePreview.previewHtml"
                              : documentKind === "svg"
                                ? "workspaces.filePreview.previewSvg"
                                : "workspaces.filePreview.previewMarkdown",
                          ),
                        },
                        {
                          id: "source",
                          label: <FileCode2 className="h-3.5 w-3.5" />,
                          title: t(
                            documentKind === "html"
                              ? "workspaces.filePreview.viewSourceHtml"
                              : documentKind === "svg"
                                ? "workspaces.filePreview.viewSourceSvg"
                                : "workspaces.filePreview.viewSourceMarkdown",
                          ),
                        },
                      ]
                }
              />
            )}
            {!editing && (
              <IconButton
                icon={<RotateCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />}
                label={t("workspaces.filePreview.reread")}
                tone="muted"
                onClick={() => setReloadKey((value) => value + 1)}
              />
            )}
            <IconButton
              icon={<FolderOpen className="h-4 w-4" />}
              label={t("workspaces.filePreview.revealInFolder")}
              tone="muted"
              onClick={() => void revealInFolder()}
            />
            <IconButton
              icon={<ExternalLink className="h-4 w-4" />}
              label={t("workspaces.filePreview.openExternal")}
              tone="muted"
              onClick={openExternal}
            />
            {onClose && (
              <IconButton
                icon={<X className="h-4 w-4" />}
                label={t("workspaces.filePreview.closePreview")}
                tone="muted"
                onClick={requestClose}
              />
            )}
          </>
        }
      />

      {externalError && (
        <div className="shrink-0 border-b border-error/30 bg-error-bg px-4 py-2 ui-type-note text-error">
          {externalError}
        </div>
      )}

      {externalChanged && editing && (
        <div
          role="status"
          className="shrink-0 border-b border-warning/35 bg-warning/10 px-4 py-2 ui-type-note text-text-secondary"
        >
          <div className="flex flex-wrap items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-warning" />
            <span className="min-w-0 flex-1">
              {saveConflict
                ? t("workspaces.filePreview.externalModifiedSaveCancelled")
                : t("workspaces.filePreview.externalModified")}
            </span>
            <TextButton
              onClick={() => void reloadFromDisk()}
              className="shrink-0 rounded-md border border-border bg-surface px-2 py-0.5 text-text"
            >
              {t("workspaces.filePreview.reloadDiscard")}
            </TextButton>
            <TextButton
              onClick={() => void handleSave(true)}
              disabled={saving}
              className="shrink-0 rounded-md border border-border bg-surface px-2 py-0.5 text-text"
            >
              {t("workspaces.filePreview.keepOverwrite")}
            </TextButton>
          </div>
        </div>
      )}

      {file?.truncated && (
        <div className="shrink-0 border-b border-border bg-surface-2/60 px-4 py-1.5 ui-type-sub text-text-muted">
          {t("workspaces.filePreview.truncatedBanner")}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-hidden">
        {loading ? (
          <PreviewState
            icon={<Spinner className="h-6 w-6" />}
            title={t("workspaces.filePreview.loadingFile")}
          />
        ) : error ? (
          <PreviewState
            icon={<AlertCircle className="h-7 w-7" />}
            title={t("workspaces.filePreview.openFailed")}
            detail={error}
          />
        ) : editing ? (
          documentKind && documentMode === "preview" ? (
            <DocumentPreview
              kind={documentKind}
              content={previewDraft}
              tab={tab}
              fileName={file?.name ?? tab.name}
              reloadKey={reloadKey}
              live
            />
          ) : (
            <div className="flex h-full min-h-0 flex-col p-section">
              {documentKind && documentMode === "split" ? (
                <div className="flex min-h-0 flex-1 gap-3">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <FileEditorPane
                      saving={saving}
                      disabled={!dirty || saving}
                      saveError={saveError}
                      onSave={handleSave}
                      draft={draft}
                      onChange={setDraft}
                    />
                  </div>
                  <div className="min-h-0 min-w-0 flex-1 overflow-hidden rounded-lg border border-border">
                    <DocumentPreview
                      kind={documentKind}
                      content={previewDraft}
                      tab={tab}
                      fileName={file?.name ?? tab.name}
                      reloadKey={reloadKey}
                      live
                    />
                  </div>
                </div>
              ) : (
                <FileEditorPane
                  saving={saving}
                  disabled={!dirty || saving}
                  saveError={saveError}
                  onSave={handleSave}
                  draft={draft}
                  onChange={setDraft}
                />
              )}
            </div>
          )
        ) : documentKind ? (
          documentMode === "preview" ? (
            <DocumentPreview
              kind={documentKind}
              content={file?.content ?? ""}
              tab={tab}
              fileName={file?.name ?? tab.name}
              reloadKey={reloadKey}
            />
          ) : (
            <CodePreview
              code={file?.content ?? ""}
              language={
                documentKind === "svg"
                  ? "xml"
                  : (file?.language ??
                    (documentKind === "html" ? "html" : "markdown"))
              }
            />
          )
        ) : file?.kind === "text" ? (
          <CodePreview code={file.content ?? ""} language={file.language ?? "text"} />
        ) : file?.kind === "subtitle" ? (
          <SubtitlePreview
            content={file.content ?? ""}
            format={subtitleFormatOf(file.name)}
            fallback={
              <CodePreview code={file.content ?? ""} language="text" />
            }
          />
        ) : file?.kind === "font" ? (
          <FontPreview
            key={`${tab.projectId}:${tab.relativePath}:${reloadKey}`}
            url={previewUrl(tab.projectId, tab.relativePath)}
            onRetry={() => setReloadKey((value) => value + 1)}
            onOpenExternal={openExternal}
          />
        ) : (file?.kind === "audio" || file?.kind === "video") ? (
          mediaError ? (
            <PreviewState
              icon={<AlertCircle className="h-7 w-7" />}
              title={t("workspaces.filePreview.mediaPlayFailed", {
                kind:
                  file.kind === "audio"
                    ? t("workspaces.filePreview.mediaAudio")
                    : t("workspaces.filePreview.mediaVideo"),
              })}
              detail={t("workspaces.filePreview.mediaCodecHint")}
              action={
                <Button variant="primary" size="sm" onClick={openExternal}>
                  {t("workspaces.filePreview.openExternal")}
                </Button>
              }
            />
          ) : file.kind === "audio" ? (
            <div className="flex h-full items-center justify-center bg-surface-2 p-section">
              <audio
                key={`${tab.projectId}:${tab.relativePath}:${reloadKey}`}
                controls
                preload="metadata"
                src={previewUrl(tab.projectId, tab.relativePath)}
                className="w-full max-w-xl"
                onError={() => setMediaError(true)}
              />
            </div>
          ) : (
            <div className="flex h-full items-center justify-center overflow-auto bg-surface-2 p-section">
              <video
                key={`${tab.projectId}:${tab.relativePath}:${reloadKey}`}
                controls
                preload="metadata"
                src={previewUrl(tab.projectId, tab.relativePath)}
                className="max-h-full max-w-full rounded-md shadow-[var(--c-shadow-sm)]"
                onError={() => setMediaError(true)}
              >
                {subtitleTrackUrl && (
                  <track
                    key={subtitleTrackUrl}
                    kind="subtitles"
                    src={subtitleTrackUrl}
                    default
                  />
                )}
              </video>
            </div>
          )
        ) : file?.kind === "image" ? (
          imageError ? (
            <PreviewState
              icon={<AlertCircle className="h-7 w-7" />}
              title={t("workspaces.filePreview.imageLoadFailed")}
              detail={t("workspaces.filePreview.imageLoadFailedDetail")}
              action={
                <div className="flex items-center gap-2">
                  <Button size="sm" onClick={() => setReloadKey((value) => value + 1)}>
                    {t("common.retry")}
                  </Button>
                  <Button variant="primary" size="sm" onClick={openExternal}>
                    {t("workspaces.filePreview.openExternal")}
                  </Button>
                </div>
              }
            />
          ) : (
            <div className="flex h-full items-center justify-center overflow-auto bg-surface-2 p-section">
              <img
                key={`${tab.projectId}:${tab.relativePath}:${reloadKey}`}
                src={previewUrl(tab.projectId, tab.relativePath)}
                alt={file.name}
                onError={() => setImageError(true)}
                className="max-h-full max-w-full rounded-md object-contain shadow-[var(--c-shadow-sm)]"
              />
            </div>
          )
        ) : file?.kind === "office" ? (
          /*
           * Word / Excel / PPT 由独立查看器解析：主进程只返回类型与大小，
           * 正文由查看器通过 nova-preview:// 按需拉取，不经过 IPC / React state。
           */
          <OfficeViewer
            projectId={tab.projectId}
            relativePath={tab.relativePath}
            name={file.name}
            reloadKey={reloadKey}
            fallback={(viewerError) => (
              <PreviewState
                icon={<FileTypeIcon name={tab.name} size={36} />}
                title={t("workspaces.filePreview.officePreviewFailed")}
                detail={
                  viewerError
                    ? t(
                        "workspaces.filePreview.officeViewerLoadFailedWithError",
                        { error: viewerError },
                      )
                    : t("workspaces.filePreview.officeViewerLoadFailed")
                }
                action={
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => setReloadKey((value) => value + 1)}
                    >
                      {t("common.retry")}
                    </Button>
                    <Button variant="primary" size="sm" onClick={openExternal}>
                      {t("workspaces.filePreview.openExternal")}
                    </Button>
                  </div>
                }
              />
            )}
          />
        ) : file?.kind === "pdf" ? (
          <OfficeViewer
            projectId={tab.projectId}
            relativePath={tab.relativePath}
            name={file.name}
            reloadKey={reloadKey}
            fallback={
              <PdfEmbed
                tab={tab}
                reloadKey={reloadKey}
                onOpenExternal={openExternal}
              />
            }
          />
        ) : file?.kind === "binary" &&
          !file.mimeType.startsWith("image/") &&
          file.mimeType !== "application/pdf" ? (
          /*
           * 未知二进制（exe / dll / zip / docx…）至少能看到文件头；
           * 超大图片 / PDF 仍走下面的兜底，十六进制对它们没有意义。
           */
          <HexPreview
            key={`${tab.projectId}:${tab.relativePath}:${reloadKey}`}
            url={previewUrl(tab.projectId, tab.relativePath)}
            size={file.size}
            onRetry={() => setReloadKey((value) => value + 1)}
            onOpenExternal={openExternal}
          />
        ) : (
          <PreviewState
            icon={<FileTypeIcon name={tab.name} size={36} />}
            title={t("workspaces.filePreview.noBuiltinPreview")}
            detail={
              file?.note ?? t("workspaces.filePreview.canOpenExternal")
            }
            action={
              <Button variant="primary" size="sm" onClick={openExternal}>
                {t("workspaces.filePreview.openExternal")}
              </Button>
            }
          />
        )}
      </div>
    </main>
  );
}

/**
 * Markdown / HTML / SVG 的统一预览视图。
 * live=true 时渲染传入的编辑草稿（分屏 / 编辑态预览），HTML 走 srcDoc；
 * 否则渲染磁盘文件（HTML 用 nova-preview:// 保留相对资源解析）。
 */
function DocumentPreview({
  kind,
  content,
  tab,
  fileName,
  reloadKey,
  live = false,
}: {
  kind: "markdown" | "html" | "svg";
  content: string;
  tab: FileTab;
  fileName: string;
  reloadKey: number;
  live?: boolean;
}) {
  const t = useT();
  const [imageError, setImageError] = useState(false);

  // 重新读取 / 内容变化时清掉上一次的渲染失败状态，允许重试
  useEffect(() => {
    setImageError(false);
  }, [reloadKey, content, live]);

  if (kind === "markdown") {
    return (
      <div className="h-full overflow-y-auto p-section">
        <div className="mx-auto max-w-[var(--c-layout-content)]">
          <StreamingMarkdown
            content={content}
            projectId={tab.projectId}
            markdownPath={tab.relativePath}
            allowHtml
          />
        </div>
      </div>
    );
  }

  if (kind === "svg") {
    if (imageError) {
      return (
        <PreviewState
          icon={<AlertCircle className="h-7 w-7" />}
          title={t("workspaces.filePreview.svgRenderFailed")}
          detail={t("workspaces.filePreview.svgRenderFailedDetail")}
        />
      );
    }
    const src = live
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(content)}`
      : previewUrl(tab.projectId, tab.relativePath);
    return (
      <div className="flex h-full items-center justify-center overflow-auto bg-surface-2 p-section">
        <img
          key={`${src.slice(0, 64)}:${live ? content.length : reloadKey}`}
          src={src}
          alt={fileName}
          onError={() => setImageError(true)}
          className="max-h-full max-w-full rounded-md object-contain shadow-[var(--c-shadow-sm)]"
        />
      </div>
    );
  }

  // HTML 统一用沙箱 iframe：不给 allow-same-origin，脚本跑在不透明源里
  return (
    <iframe
      key={`${tab.projectId}:${tab.relativePath}:${reloadKey}`}
      {...(live
        ? { srcDoc: content }
        : { src: previewDocumentUrl(tab.projectId, tab.relativePath) })}
      title={fileName}
      sandbox="allow-scripts"
      className="h-full w-full border-0 bg-surface"
    />
  );
}

/**
 * HTML 文档的预览地址：项目 id 放在 host 上。
 *
 * 页面里的相对资源引用（./style.css、../img/a.png）解析后仍落在同一个
 * host，主进程据此知道是哪个项目，从而正确读取工作区里的其它文件。
 */
function previewDocumentUrl(projectId: string, relativePath: string): string {
  const path = relativePath
    .split(/[\\/]+/)
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `nova-preview://${projectId}/${path}`;
}

/**
 * PDF 兜底：查看器组件不可用时回落到 Chromium 内置 PDF 查看器。
 *
 * 不能把 nova-preview:// 直接交给 <embed>：Chromium 的 PDF 查看器只接管
 * http(s)/file/blob 等 URL，自定义协议会得到空白框。先把字节拉下来做成
 * Blob URL，实测 12MB 级别也能立即渲染。
 */
function PdfEmbed({
  tab,
  reloadKey,
  onOpenExternal,
}: {
  tab: FileTab;
  reloadKey: number;
  onOpenExternal: () => void;
}) {
  const t = useT();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setUrl(null);
    setError(null);

    fetch(previewUrl(tab.projectId, tab.relativePath))
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const blob = await response.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((err) => {
        if (!cancelled) setError(String(err));
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [tab.projectId, tab.relativePath, reloadKey]);

  if (error) {
    return (
      <PreviewState
        icon={<AlertCircle className="h-7 w-7" />}
        title={t("workspaces.filePreview.pdfLoadFailed")}
        detail={error}
        action={
          <Button variant="primary" size="sm" onClick={onOpenExternal}>
            {t("workspaces.filePreview.openExternal")}
          </Button>
        }
      />
    );
  }

  if (!url) {
    return (
      <PreviewState
        icon={<Spinner className="h-6 w-6" />}
        title={t("workspaces.filePreview.pdfLoading")}
        detail={t("workspaces.filePreview.pdfFallbackDetail")}
      />
    );
  }

  return (
    <embed
      src={url}
      type="application/pdf"
      className="h-full w-full"
      title={tab.name}
    />
  );
}

function CodePreview({ code, language }: { code: string; language: string }) {
  const { codeTheme } = useSkin();
  const [highlighted, setHighlighted] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let cancelTask: (() => void) | null = null;

    /*
     * 动态加载 + 分帧队列高亮：
     * - 不再静态 import Shiki，打开普通文本/图片预览不会顺带加载 2.7MB 高亮包；
     * - 超大文件在 highlightCodeScheduled 内部按上限退化为纯文本，避免一次
     *   同步 tokenize 卡死主线程。
     */
    void import("../../lib/shiki")
      .then((shiki) => {
        if (cancelled) return;
        cancelTask = shiki.highlightCodeScheduled(
          code,
          language,
          codeTheme,
          (html) => {
            if (cancelled) return;
            setHighlighted(html ? stripPreTag(html) : null);
          },
        );
      })
      .catch(() => {
        // 加载失败保持纯文本
      });

    return () => {
      cancelled = true;
      cancelTask?.();
    };
  }, [code, language, codeTheme]);

  return (
    <div className="h-full overflow-auto p-4">
      {highlighted ? (
        <pre
          className="min-h-full whitespace-pre ui-type-code"
          dangerouslySetInnerHTML={{ __html: highlighted }}
        />
      ) : (
        <pre className="min-h-full whitespace-pre ui-type-code text-text-secondary">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}

function PreviewState({
  icon,
  title,
  detail,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  detail?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-text-muted">
      <span className="opacity-45">{icon}</span>
      <p className="ui-type-item text-text-secondary">{title}</p>
      {detail && <p className="max-w-md ui-type-note">{detail}</p>}
      {action}
    </div>
  );
}
