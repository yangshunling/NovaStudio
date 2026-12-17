// ============================================================================
// 文件条目 — @ 提及文件选择
// ============================================================================

export interface FileEntry {
  name: string;
  /** 相对于项目根目录的路径（正斜杠分隔） */
  relativePath: string;
  isDirectory: boolean;
}

// ============================================================================
// Git 工作区状态 — 文件树标记
// ============================================================================

export type GitStatusKind =
  | "untracked"
  | "added"
  | "modified"
  | "deleted"
  | "renamed"
  | "copied"
  | "conflicted"
  | "changed";

export interface GitFileStatus {
  /** 相对于当前项目根目录的路径（正斜杠分隔） */
  relativePath: string;
  status: GitStatusKind;
}

export interface GitStatusSummary {
  /** 当前目录是否位于 Git 工作区，且 git 命令可用 */
  available: boolean;
  branch: string | null;
  files: GitFileStatus[];
}

// ============================================================================
// 文件预览 — 工作区文件只读打开
// ============================================================================

export type FilePreviewKind =
  | "text"
  | "markdown"
  /** 可渲染的 HTML 文档：预览用沙箱 iframe，源码走代码高亮 */
  | "html"
  | "image"
  | "pdf"
  /** 音视频：由 nova-preview:// 流式读取，交给 <audio> / <video> 播放 */
  | "audio"
  | "video"
  /** SVG：渲染与源码可切换，源码随预览一起返回 */
  | "svg"
  /** 字体：渲染层用 FontFace 加载后展示样张 */
  | "font"
  /** 字幕：按时间轴列出，可挂到同名视频上 */
  | "subtitle"
  /**
   * Office 文档（Word / Excel / PPT）：交给独立查看器渲染。
   * 主进程只返回类型与大小，不读取正文，避免把二进制当文本处理。
   */
  | "office"
  | "binary";

/** Office 文档的具体门类：决定查看器用哪条渲染链路 */
export type OfficePreviewKind = "word" | "spreadsheet" | "presentation";

export interface FilePreview {
  name: string;
  relativePath: string;
  kind: FilePreviewKind;
  mimeType: string;
  size: number;
  /** kind = office 时的具体门类 */
  officeKind?: OfficePreviewKind;
  language?: string;
  content?: string;
  truncated?: boolean;
  note?: string;
  /** 视频同目录下的字幕文件（相对项目根，`/` 分隔） */
  subtitlePath?: string;
  /** 字幕格式：vtt 可直接作为 <track>，srt 需要先转成 WebVTT */
  subtitleKind?: "vtt" | "srt";
  /** 读取时的文件修改时间：保存时作为基线，用于检测外部变更冲突 */
  mtimeMs?: number;
}

export type ReadFileResult =
  | { ok: true; file: FilePreview }
  | { ok: false; error: string };

/** 保存项目内文本文件：失败时返回可直接展示的错误文案 */
export type WriteFileResult =
  | { ok: true; mtimeMs?: number }
  | { ok: false; error: string; conflict?: boolean };

/** Markdown 内嵌图片：按所在文档目录解析后转成 data URL，供渲染进程展示 */
export type ReadEmbeddedImageResult =
  | { ok: true; dataUrl: string; mimeType: string }
  | { ok: false; error: string };

export interface OpenFileExternalResult {
  ok: boolean;
  error?: string;
}

// ============================================================================
// 系统终端
// ============================================================================

export interface TerminalCreateResult {
  id: string;
  cwd: string;
  shell: string;
}

export interface TerminalDataPayload {
  id: string;
  data: string;
}

export interface TerminalExitPayload {
  id: string;
  exitCode: number;
  signal?: number;
}
