/**
 * 文件预览的文档 / PDF / 状态占位子组件
 *
 * 从 FilePreview 主组件拆出，按文件类型独立演进。
 */

import { useEffect, useState } from "react";
import type React from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "../ui/Button";
import { Spinner } from "../ui/Spinner";
import { StreamingMarkdown } from "../ui/MarkdownRenderer";
import { previewUrl } from "../../lib/preview-url";
import { useT } from "../../i18n";
import type { FileTab } from "../../stores/fileViewer";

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


export { DocumentPreview, PdfEmbed, PreviewState };
