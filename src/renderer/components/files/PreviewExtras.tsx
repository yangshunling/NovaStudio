/**
 * 文件预览的扩展视图
 *
 * - FontPreview：用 FontFace 加载 ttf / otf / woff / woff2，展示样张；
 * - SubtitlePreview：把 srt / vtt / ass 解析成时间轴；
 * - HexPreview：未知二进制按前 32KB 做十六进制查看。
 *
 * 三者都不引入依赖：字体和字幕是浏览器原生能力，十六进制只读字节。
 */

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { formatBytes } from "../../lib/utils";
import { formatCueTime, parseSubtitle, type SubtitleFormat } from "../../lib/subtitles";
import { Spinner } from "../ui/Spinner";
import { Button } from "../ui/Button";
import { useT } from "../../i18n";
import { useTheme } from "../../hooks/useTheme";

// ============================================================================
// 字体
// ============================================================================

const SAMPLE_LATIN = "The quick brown fox jumps over the lazy dog";
const SAMPLE_CJK = "永和九年，岁在癸丑，暮春之初，会于会稽山阴之兰亭。";
const SAMPLE_SYMBOLS = "0123456789 !@#$%^&*() {} [] <> ?/\\ ©®™ αβγπ";

/** 样张字号以全局基准字号 12px 为原点，按比例跟随设置缩放 */
const FONT_BASE_SIZE = 12;
const FONT_SAMPLE_SIZES = [16, 20, 24, 32, 48, 64] as const;

function scaleSampleSize(base: number, fontSize: number): number {
  return Math.max(1, Math.round((base * fontSize) / FONT_BASE_SIZE));
}

export function FontPreview({
  url,
  onRetry,
  onOpenExternal,
}: {
  url: string;
  onRetry?: () => void;
  onOpenExternal?: () => void;
}) {
  /** 每个预览实例用独立的 family，避免与系统字体或其他预览串味 */
  const [family] = useState(
    () => `nova-preview-font-${Math.random().toString(36).slice(2, 10)}`,
  );
  const t = useT();
  const { fontSize } = useTheme();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let alive = true;
    const face = new FontFace(family, `url("${url}")`);
    setState("loading");

    face
      .load()
      .then((loaded) => {
        if (!alive) return;
        document.fonts.add(loaded);
        setState("ready");
      })
      .catch(() => {
        if (alive) setState("error");
      });

    return () => {
      alive = false;
      try {
        document.fonts.delete(face);
      } catch {
        // 字体没加载成功时 delete 也可能失败，忽略
      }
    };
  }, [family, url]);

  if (state === "error") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-text-muted">
        <p className="ui-type-item text-text-secondary">
          {t("workspaces.preview.fontLoadFailed")}
        </p>
        <p className="max-w-md ui-type-note">
          {t("workspaces.preview.fontLoadFailedDetail")}
        </p>
        {(onRetry || onOpenExternal) && (
          <div className="mt-1 flex items-center gap-2">
            {onRetry && (
              <Button size="sm" onClick={onRetry}>
                {t("common.retry")}
              </Button>
            )}
            {onOpenExternal && (
              <Button variant="primary" size="sm" onClick={onOpenExternal}>
                {t("workspaces.filePreview.openExternal")}
              </Button>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto bg-surface-2 p-section">
      <div className="mx-auto max-w-[var(--c-layout-content)] space-y-4">
        <div className="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3 ui-type-note text-text-muted">
          {state === "loading" ? (
            <>
              <Spinner className="h-4 w-4" />
              {t("workspaces.preview.fontLoading")}
            </>
          ) : (
            <>
              <span
                className="grid h-9 w-9 place-items-center rounded-md border border-border bg-surface-2 text-text"
                style={{ fontFamily: family, fontSize: scaleSampleSize(20, fontSize) }}
              >
                Aa
              </span>
              {t("workspaces.preview.fontLoaded")}
            </>
          )}
        </div>

        <div
          className="rounded-lg border border-border bg-surface p-6"
          style={{ fontFamily: family }}
        >
          <div
            className="text-text"
            style={{
              fontSize: scaleSampleSize(64, fontSize),
              lineHeight: 1.15,
            }}
          >
            {t("workspaces.preview.fontSampleTitle")}
          </div>
          <div
            className="mt-2 break-words text-text-secondary"
            style={{ fontSize: scaleSampleSize(24, fontSize) }}
          >
            {SAMPLE_CJK}
          </div>
        </div>

        <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
          {FONT_SAMPLE_SIZES.map((base) => {
            const size = scaleSampleSize(base, fontSize);
            return (
              <div key={base} className="flex gap-5 px-4 py-3">
                <span className="w-12 shrink-0 pt-1 tabular-nums ui-type-code text-text-muted">
                  {size}px
                </span>
                <div
                  className="min-w-0 flex-1 break-words text-text-secondary"
                  style={{ fontFamily: family, fontSize: size, lineHeight: 1.4 }}
                >
                  {SAMPLE_LATIN}
                </div>
              </div>
            );
          })}
        </div>

        <div
          className="space-y-2 rounded-lg border border-border bg-surface p-4 text-text-secondary"
          style={{ fontFamily: family, fontSize: scaleSampleSize(18, fontSize), lineHeight: 1.7 }}
        >
          <p className="break-words">{SAMPLE_CJK}</p>
          <p className="break-words text-text-muted">{SAMPLE_SYMBOLS}</p>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 字幕
// ============================================================================

export function SubtitlePreview({
  content,
  format,
  fallback,
}: {
  content: string;
  format: SubtitleFormat;
  /** 一条都解析不出来时显示的源码视图 */
  fallback: ReactNode;
}) {
  const t = useT();
  const cues = useMemo(() => parseSubtitle(content, format), [content, format]);

  if (cues.length === 0) return <>{fallback}</>;

  const lastEnd = cues[cues.length - 1].endMs;

  return (
    <div className="h-full overflow-y-auto p-section">
      <div className="mx-auto max-w-[var(--c-layout-content)]">
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 ui-type-note text-text-muted">
          <span>{t("workspaces.preview.subtitleCount", { count: cues.length })}</span>
          <span>
            {t("workspaces.preview.subtitleTotal", {
              time: formatCueTime(lastEnd),
            })}
          </span>
          <span className="uppercase">{format}</span>
        </div>

        <ol className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
          {cues.map((cue, index) => (
            <li key={`${cue.startMs}-${index}`} className="flex gap-5 px-4 py-2.5">
              <span className="w-32 shrink-0 pt-0.5 tabular-nums ui-type-code text-text-muted">
                {formatCueTime(cue.startMs)}
                <span className="block text-text-muted/60">
                  {formatCueTime(cue.endMs)}
                </span>
              </span>
              <span className="min-w-0 flex-1 whitespace-pre-line break-words ui-type-item text-text-secondary">
                {cue.text}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

// ============================================================================
// 十六进制
// ============================================================================

/** 只读前 32KB：足够看清文件头，也不会让大文件卡住渲染 */
const HEX_LIMIT = 32 * 1024;

async function readPrefix(response: Response, limit: number): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  if (!reader) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    return buffer.slice(0, limit);
  }

  const chunks: Uint8Array[] = [];
  let total = 0;

  while (total < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    const remain = limit - total;
    const slice = value.length > remain ? value.subarray(0, remain) : value;
    chunks.push(slice);
    total += slice.length;
    if (total >= limit) {
      await reader.cancel().catch(() => {});
      break;
    }
  }

  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

export function HexPreview({
  url,
  size,
  onRetry,
  onOpenExternal,
}: {
  url: string;
  size: number;
  onRetry?: () => void;
  onOpenExternal?: () => void;
}) {
  const t = useT();
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setBytes(null);
    setError(null);

    fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return readPrefix(response, HEX_LIMIT);
      })
      .then((data) => {
        if (!cancelled) setBytes(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(String(err));
      });

    return () => {
      cancelled = true;
    };
  }, [url]);

  const rows = useMemo(() => {
    if (!bytes) return [];
    const result: { offset: string; hex: string; ascii: string }[] = [];

    for (let start = 0; start < bytes.length; start += 16) {
      const slice = bytes.subarray(start, start + 16);
      const hex = Array.from({ length: 16 }, (_, index) =>
        index < slice.length ? slice[index].toString(16).padStart(2, "0") : "  ",
      ).join(" ");
      const ascii = Array.from(slice)
        .map((byte) => (byte >= 0x20 && byte <= 0x7e ? String.fromCharCode(byte) : "."))
        .join("");
      result.push({
        offset: start.toString(16).padStart(8, "0"),
        hex,
        ascii,
      });
    }

    return result;
  }, [bytes]);

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-text-muted">
        <p className="ui-type-item text-text-secondary">
          {t("workspaces.preview.readFailed")}
        </p>
        <p className="max-w-md ui-type-note">{error}</p>
        {(onRetry || onOpenExternal) && (
          <div className="mt-1 flex items-center gap-2">
            {onRetry && (
              <Button size="sm" onClick={onRetry}>
                {t("common.retry")}
              </Button>
            )}
            {onOpenExternal && (
              <Button variant="primary" size="sm" onClick={onOpenExternal}>
                {t("workspaces.filePreview.openExternal")}
              </Button>
            )}
          </div>
        )}
      </div>
    );
  }

  if (!bytes) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-text-muted">
        <Spinner className="h-4 w-4" />
        {t("workspaces.preview.readingHeader")}
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto bg-surface-2">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border bg-surface px-4 py-2 ui-type-note text-text-muted">
        <span className="text-text-secondary">
          {t("workspaces.preview.hexTitle")}
        </span>
        <span>
          {size > bytes.length
            ? t("workspaces.preview.hexShownTotal", {
                shown: formatBytes(bytes.length),
                total: formatBytes(size),
              })
            : t("workspaces.preview.hexShown", {
                shown: formatBytes(bytes.length),
              })}
        </span>
      </div>

      <pre className="min-w-max px-4 py-3 ui-type-code">
        {rows.map((row) => (
          <div key={row.offset} className="flex gap-4">
            <span className="select-none text-text-muted/70">{row.offset}</span>
            <span className="text-text-secondary">{row.hex}</span>
            <span className="text-text-muted">{row.ascii}</span>
          </div>
        ))}
      </pre>
    </div>
  );
}
