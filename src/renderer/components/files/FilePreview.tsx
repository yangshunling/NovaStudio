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
  Pencil,
  RotateCw,
  X,
} from "lucide-react";
import type {
  FilePreview as FilePreviewData,
} from "@shared/types";
import { ipc } from "../../lib/ipc";
import { useSkin } from "../../hooks/useTheme";
import { getHighlighter, highlightCodeSync } from "../../lib/shiki";
import {
  formatBytes,
  isSameText,
  normalizeNewlines,
  stripPreTag,
  toMessage,
} from "../../lib/utils";
import { previewUrl } from "../../lib/preview-url";
import { MarkdownRenderer } from "../ui/MarkdownRenderer";
import { FontPreview, HexPreview, SubtitlePreview } from "./PreviewExtras";
import { OfficeViewer } from "./OfficeViewer";
import { subtitleFormatOf, srtToVtt } from "../../lib/subtitles";
import { Button } from "../ui/Button";
import { FileTypeIcon } from "../ui/FileTypeIcon";
import { IconButton } from "../ui/IconButton";
import { PageHeader } from "../ui/Page";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import type { FileTab } from "../../stores/fileViewer";
import { Spinner } from "../ui/Spinner";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import {
  forgetFileTab,
  registerFileTabSaver,
  setFileTabDirty,
} from "../../lib/file-dirty";
import {
  clearFileDraft,
  readFileDraft,
  writeFileDraft,
} from "../../lib/file-draft-cache";
import { CodeTextarea, EditorBar } from "../asset/EditorUi";

/** 可以在 Nova 内编辑的预览类型：都带有完整文本内容 */
const EDITABLE_KINDS = new Set<FilePreviewData["kind"]>([
  "text",
  "markdown",
  "html",
  "svg",
  "subtitle",
]);

export function FilePreview({
  tab,
  onClose,
}: {
  tab: FileTab;
  /** 传入时在标题栏末尾展示关闭按钮 */
  onClose?: () => void;
}) {
  const [file, setFile] = useState<FilePreviewData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  /** Markdown / HTML 的渲染与源码切换；切换文件时重置为渲染 */
  const [documentMode, setDocumentMode] = useState<"preview" | "source">(
    "preview",
  );
  const [externalError, setExternalError] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState(false);
  const [subtitleTrackUrl, setSubtitleTrackUrl] = useState<string | null>(null);

  /** 编辑态：draft 是当前草稿，savedContent 是最近一次保存 / 读取的内容 */
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [savedContent, setSavedContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** 已为哪个标签载入正文：切换标签时避免把旧草稿写给新标签 */
  const [loadedTabId, setLoadedTabId] = useState<string | null>(null);

  const editable = Boolean(
    file && !file.truncated && file.content !== undefined && EDITABLE_KINDS.has(file.kind),
  );
  const dirty = editing && !isSameText(draft, savedContent);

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
  ]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setExternalError(null);
    setMediaError(false);
    setDocumentMode("preview");
    setEditing(false);
    setSaving(false);
    setSaveError(null);
    setLoadedTabId(null);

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
        // 只有磁盘内容与暂存草稿的基线一致才恢复：文件被外部改过时
        // 继续用旧草稿保存会覆盖别人的修改
        if (
          cached &&
          EDITABLE_KINDS.has(result.file.kind) &&
          !result.file.truncated &&
          isSameText(cached.savedContent, content)
        ) {
          setDraft(cached.draft);
          setSavedContent(content);
          setEditing(cached.editing);
        } else {
          clearFileDraft(tab.id);
          setDraft(content);
          setSavedContent(content);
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
  }, [tab.projectId, tab.relativePath, reloadKey]);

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
    if (!result.ok) setExternalError(result.error ?? "无法使用系统程序打开文件");
  };

  const startEditing = () => {
    const content = normalizeNewlines(file?.content ?? "");
    setDraft(content);
    setSavedContent(content);
    setSaveError(null);
    setEditing(true);
  };

  /** 退出编辑 / 关闭预览 / 切换标签前：有未保存修改时先确认 */
  const confirmDiscard = async (): Promise<boolean> => {
    if (!dirty) return true;
    const discarded = await confirmDialog({
      title: "放弃未保存的修改？",
      message: `${tab.name} 的修改尚未保存。`,
      confirmLabel: "放弃修改",
      tone: "danger",
    });
    if (discarded) forgetFileTab(tab.id);
    return discarded;
  };

  const exitEditing = async () => {
    if (!(await confirmDiscard())) return;
    setEditing(false);
    setSaveError(null);
    setDraft(savedContent);
  };

  /** 保存草稿；返回是否成功（关窗「保存并退出」依赖这个结果） */
  const handleSave = async (): Promise<boolean> => {
    if (!file || !editing || file.truncated || saving) return false;
    if (!dirty) return true;
    setSaving(true);
    setSaveError(null);
    try {
      const result = await ipc.writeFile(
        tab.projectId,
        tab.relativePath,
        draft,
      );
      if (!result.ok) {
        setSaveError(result.error);
        toast.error(result.error, 5000);
        return false;
      }
      setSavedContent(draft);
      setFile({
        ...file,
        content: draft,
        size: new TextEncoder().encode(draft).byteLength,
        truncated: false,
      });
      toast.success(`${file.name} 已保存`);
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
  const saveRef = useRef(handleSave);
  saveRef.current = handleSave;

  useEffect(() => {
    if (!dirty) {
      registerFileTabSaver(tab.id, null);
      return;
    }
    registerFileTabSaver(tab.id, () => saveRef.current());
    return () => registerFileTabSaver(tab.id, null);
  }, [tab.id, dirty]);

  const requestClose = async () => {
    if (!(await confirmDiscard())) return;
    onClose?.();
  };

  return (
    <main className="relative flex h-full min-h-0 flex-col overflow-hidden">
      <PageHeader
        icon={<FileTypeIcon name={tab.name} size={17} />}
        title={tab.name}
        hue="blue"
        subtitle={tab.relativePath}
        actions={
          <>
            {file && (
              <span className="mr-1 hidden ui-type-note text-text-muted sm:inline">
                {formatBytes(file.size)}
                {file.truncated ? " · 已截断" : ""}
              </span>
            )}
            {editing ? (
              <>
                <span className="mr-1 ui-type-note text-text-muted">
                  {saving ? "正在保存…" : dirty ? "未保存" : "已保存"}
                </span>
                <Button size="sm" className="mr-1" onClick={exitEditing}>
                  退出编辑
                </Button>
              </>
            ) : editable ? (
              <Button
                size="sm"
                icon={<Pencil className="h-3.5 w-3.5" />}
                className="mr-1"
                onClick={startEditing}
              >
                编辑
              </Button>
            ) : null}
            {!editing &&
              (file?.kind === "markdown" ||
                file?.kind === "html" ||
                file?.kind === "svg") && (
              <SegmentedTabs
                size="sm"
                value={documentMode}
                onChange={setDocumentMode}
                className="mr-1"
                options={[
                  {
                    id: "preview",
                    label: <Eye className="h-3.5 w-3.5" />,
                    title: `预览 ${
                      file.kind === "html"
                        ? "HTML 页面"
                        : file.kind === "svg"
                          ? "SVG 图片"
                          : "Markdown"
                    }`,
                  },
                  {
                    id: "source",
                    label: <FileCode2 className="h-3.5 w-3.5" />,
                    title: `查看 ${
                      file.kind === "html"
                        ? "HTML"
                        : file.kind === "svg"
                          ? "SVG"
                          : "Markdown"
                    } 源码`,
                  },
                ]}
              />
            )}
            {!editing && (
              <IconButton
                icon={<RotateCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />}
                label="重新读取文件"
                tone="muted"
                onClick={() => setReloadKey((value) => value + 1)}
              />
            )}
            <IconButton
              icon={<ExternalLink className="h-4 w-4" />}
              label="用系统默认程序打开"
              tone="muted"
              onClick={openExternal}
            />
            {onClose && (
              <IconButton
                icon={<X className="h-4 w-4" />}
                label="关闭预览"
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

      <div className="min-h-0 flex-1 overflow-hidden">
        {loading ? (
          <PreviewState
            icon={<Spinner className="h-6 w-6" />}
            title="正在读取文件"
          />
        ) : error ? (
          <PreviewState
            icon={<AlertCircle className="h-7 w-7" />}
            title="无法打开文件"
            detail={error}
          />
        ) : editing ? (
          <div
            className="flex h-full min-h-0 flex-col p-section"
            onKeyDown={(event) => {
              if (
                (event.ctrlKey || event.metaKey) &&
                event.key.toLowerCase() === "s"
              ) {
                event.preventDefault();
                // 其他页面（如提示词）在 window 上也有 Ctrl+S：只保存当前文件
                event.stopPropagation();
                void handleSave();
              }
            }}
          >
            <EditorBar
              label={
                <>
                  编辑内容
                  <span className="ui-type-note font-normal text-text-muted">
                    Ctrl+S 保存
                  </span>
                </>
              }
              saving={saving}
              disabled={!dirty || saving}
              error={saveError}
              onSave={handleSave}
            />
            <CodeTextarea
              value={draft}
              onChange={setDraft}
              minHeightClass="min-h-[240px]"
            />
          </div>
        ) : (file?.kind === "markdown" ||
          file?.kind === "html" ||
          file?.kind === "svg") ? (
          documentMode === "preview" ? (
            file.kind === "markdown" ? (
              <div className="h-full overflow-y-auto p-section">
                <div className="mx-auto max-w-[var(--c-layout-content)]">
                  <MarkdownRenderer
                    content={file.content ?? ""}
                    projectId={tab.projectId}
                    markdownPath={tab.relativePath}
                    allowHtml
                  />
                </div>
              </div>
            ) : file.kind === "svg" ? (
              <div className="flex h-full items-center justify-center overflow-auto bg-surface-2 p-section">
                <img
                  src={previewUrl(tab.projectId, tab.relativePath)}
                  alt={file.name}
                  className="max-h-full max-w-full rounded-md object-contain shadow-[var(--c-shadow-sm)]"
                />
              </div>
            ) : (
              /*
               * HTML 用沙箱 iframe 渲染：
               * - 不用 dangerouslySetInnerHTML：页面里的脚本 / 样式会直接
               *   进入宿主 DOM，既可能污染界面，也拿不到独立的视口滚动；
               * - sandbox 只给 allow-scripts，不给 allow-same-origin：
               *   页面能正常跑自己的脚本，但处于不透明源，读不到宿主状态；
               * - src 走 nova-preview://<projectId>/<相对路径>，页面内的
               *   ./style.css 等相对资源因此能按同一项目解析。
               */
              <iframe
                key={`${tab.projectId}:${tab.relativePath}:${reloadKey}`}
                src={previewDocumentUrl(tab.projectId, tab.relativePath)}
                title={file.name}
                sandbox="allow-scripts"
                className="h-full w-full border-0 bg-white"
              />
            )
          ) : (
            <CodePreview
              code={file.content ?? ""}
              language={
                file.kind === "svg"
                  ? "xml"
                  : (file.language ?? (file.kind === "html" ? "html" : "markdown"))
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
          <FontPreview url={previewUrl(tab.projectId, tab.relativePath)} />
        ) : (file?.kind === "audio" || file?.kind === "video") ? (
          mediaError ? (
            <PreviewState
              icon={<AlertCircle className="h-7 w-7" />}
              title={`无法播放该${file.kind === "audio" ? "音频" : "视频"}`}
              detail="Chromium 可能不支持该文件使用的编码（如 HEVC / AC-3），可以换用系统默认程序播放。"
              action={
                <Button variant="primary" size="sm" onClick={openExternal}>
                  用系统默认程序打开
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
          <div className="flex h-full items-center justify-center overflow-auto bg-surface-2 p-section">
            <img
              src={previewUrl(tab.projectId, tab.relativePath)}
              alt={file.name}
              className="max-h-full max-w-full rounded-md object-contain shadow-[var(--c-shadow-sm)]"
            />
          </div>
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
            fallback={
              <PreviewState
                icon={<FileTypeIcon name={tab.name} size={36} />}
                title="无法内置预览该文档"
                detail="文档查看器未能加载，可以换用系统默认程序打开。"
                action={
                  <Button variant="primary" size="sm" onClick={openExternal}>
                    用系统默认程序打开
                  </Button>
                }
              />
            }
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
            url={previewUrl(tab.projectId, tab.relativePath)}
            size={file.size}
          />
        ) : (
          <PreviewState
            icon={<FileTypeIcon name={tab.name} size={36} />}
            title="该文件暂不支持内置预览"
            detail={file?.note ?? "可以使用系统默认程序打开"}
            action={
              <Button variant="primary" size="sm" onClick={openExternal}>
                用系统默认程序打开
              </Button>
            }
          />
        )}
      </div>
    </main>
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
        title="无法加载 PDF"
        detail={error}
        action={
          <Button variant="primary" size="sm" onClick={onOpenExternal}>
            用系统默认程序打开
          </Button>
        }
      />
    );
  }

  if (!url) {
    return (
      <PreviewState
        icon={<Spinner className="h-6 w-6" />}
        title="正在加载 PDF"
        detail="文档查看器不可用，正在回落到内置查看器"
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

    const render = () => {
      const html = highlightCodeSync(code, language, codeTheme);
      if (html) setHighlighted(stripPreTag(html));
    };

    render();
    getHighlighter().then(() => {
      if (!cancelled) render();
    });

    return () => {
      cancelled = true;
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
