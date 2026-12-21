/**
 * 知识库资产目录
 *
 * 与 Skill / MCP 同构：磁盘目录是唯一事实来源。
 * - 每个知识库 = ~/.novastudio/knowledge/<slug>/，元信息存目录内 .kb.json
 * - 接受任意格式文件；文件直接落盘，不建全文索引 / 不复制正文到数据库
 *
 * 本模块只负责扫描与文件 CRUD；运行时如何注入给数字员工
 * 在 knowledge/runtime.ts，IPC 选择框在 ipc/handlers/knowledge.ts。
 */

import { existsSync } from "fs";
import { t } from "../i18n";
import { copyFile, mkdir, readFile, readdir, rm, stat } from "fs/promises";
import { basename, extname, join, relative, resolve, sep } from "path";
import { isTextFile } from "../../shared/file-kinds";
import { DATA_DIR, isInside, isInsideReal } from "../utils/paths";
import { createCachedList } from "../utils/cached-list";
import { walkDirectory, type WalkEntry } from "../utils/walk";
import {
  readTextFileLimited,
  writeFileAtomic,
  writeTextFileLimited,
} from "../utils/fs";
import type {
  KnowledgeBaseAsset,
  KnowledgeDocument,
  KnowledgeDocumentContent,
  KnowledgeDocumentWriteResult,
  KnowledgeUploadResult,
  KnowledgeWriteResult,
} from "../../shared/types";
import { errorMessage } from "../../shared/error";
import { parseJsonSafe } from "../../shared/json";

/** Nova 知识库根目录 */
const KNOWLEDGE_ROOT = join(DATA_DIR, "knowledge");

/** 知识库元信息文件名（UI 不展示） */
const META_FILE = ".kb.json";

/** 知识库手动排序文件名（放在知识库根目录，不进入各知识库目录） */
const ORDER_FILE = ".order.json";

/** 单文件上限：100MB */
const MAX_FILE_BYTES = 100 * 1024 * 1024;

/** 预览抽屉读取上限 */
const PREVIEW_MAX_BYTES = 2 * 1024 * 1024;

/** 单个知识库的扫描上限，避免异常目录拖垮主进程 */
const MAX_SCAN_FILES = 5000;
const MAX_SCAN_DEPTH = 12;

/** 并发 stat / 目录读取的上限，避免同时打开过多文件句柄 */
const SCAN_CONCURRENCY = 8;

interface KnowledgeMeta {
  name: string;
  description: string;
  createdAt: number;
  updatedAt: number;
}

/** 轻量列表条目：只来自根目录与 .kb.json，不含递归统计的文档数与总大小 */
export interface KnowledgeBaseMetaAsset {
  id: string;
  slug: string;
  name: string;
  description: string;
  path: string;
  updatedAt: number;
}

/** 内部操作只需要的知识库定位信息 */
type KnowledgeBaseLocation = Pick<KnowledgeBaseAsset, "id" | "path">;

interface ScanResult {
  documents: KnowledgeDocument[];
  documentCount: number;
  totalBytes: number;
  latestUpdatedAt: number;
}

function toPosix(path: string): string {
  return path.split(sep).join("/");
}

/**
 * 按固定上限并发执行异步任务，结果顺序与输入一致。
 * 调用方需自行捕获单个任务的异常（或让异常中断整批）。
 */
async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const runnerCount = Math.min(limit, items.length);
  const runners: Promise<void>[] = [];
  for (let i = 0; i < runnerCount; i += 1) {
    runners.push(
      (async () => {
        while (true) {
          const index = next;
          next += 1;
          if (index >= items.length) return;
          results[index] = await worker(items[index], index);
        }
      })(),
    );
  }
  await Promise.all(runners);
  return results;
}

// ============================================================================
// 路径安全
// ============================================================================

/**
 * 相对路径 → 绝对路径。
 *
 * 只接受知识库内部的相对路径：拒绝 `..`、绝对路径与空段落，
 * 避免 IPC 参数构造出越界读写。
 */
function resolveRelative(root: string, relativePath: string): string | null {
  const normalized = relativePath.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!normalized) return resolve(root);
  const parts = normalized.split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..")) {
    return null;
  }

  const rootAbs = resolve(root);
  const target = resolve(rootAbs, normalized);
  return isInside(rootAbs, target) ? target : null;
}

// ============================================================================
// 扫描
// ============================================================================

async function readMeta(
  dir: string,
  fallbackName: string,
  fallbackTime: number,
): Promise<KnowledgeMeta> {
  let raw = "";
  try {
    raw = await readFile(join(dir, META_FILE), "utf8");
  } catch {
    // 元信息文件缺失时用调用方提供的默认值
  }
  const value = parseJsonSafe<Partial<KnowledgeMeta>>(raw, {});
  return {
    name:
      typeof value.name === "string" && value.name.trim()
        ? value.name.trim()
        : fallbackName,
    description:
      typeof value.description === "string" ? value.description : "",
    createdAt:
      typeof value.createdAt === "number" ? value.createdAt : fallbackTime,
    updatedAt:
      typeof value.updatedAt === "number" ? value.updatedAt : fallbackTime,
  };
}

/**
 * 手动排序：记录 slug 的展示顺序，存在知识库根目录的 .order.json。
 *
 * 文件缺失或损坏时返回空数组，列表退回按名称排序。
 * 用独立文件而不是写回每个 .kb.json，避免排序动作触碰知识库元信息。
 */
async function readOrderFile(): Promise<string[]> {
  try {
    const raw = await readFile(join(KNOWLEDGE_ROOT, ORDER_FILE), "utf8");
    const value = parseJsonSafe<{ order?: unknown }>(raw, {});
    return Array.isArray(value.order)
      ? value.order.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

async function writeOrderFile(order: string[]): Promise<void> {
  await mkdir(KNOWLEDGE_ROOT, { recursive: true });
  await writeFileAtomic(
    join(KNOWLEDGE_ROOT, ORDER_FILE),
    `${JSON.stringify({ order }, null, 2)}\n`,
  );
}

/** 递归收集知识库内的全部文件；跳过隐藏项与符号链接 */
async function scanDocuments(root: string): Promise<ScanResult> {
  // walkDirectory 不返回 size / mtime：先按原有深度 / 数量 / 符号链接语义
  // 收集文件列表（保持遍历顺序），再并发补齐 stat 信息。
  const entries: WalkEntry[] = [];
  await walkDirectory(
    root,
    {
      maxDepth: MAX_SCAN_DEPTH,
      maxFiles: MAX_SCAN_FILES,
      filter: (name) => !name.startsWith("."),
      // 知识库不跟随符号链接：链接可能指向知识库之外，破坏目录边界
      followSymlinks: false,
    },
    (entry) => {
      if (!entry.isDirectory) entries.push(entry);
    },
  );

  const scanned = await mapWithConcurrency(
    entries,
    SCAN_CONCURRENCY,
    async (entry): Promise<KnowledgeDocument | null> => {
      try {
        const info = await stat(entry.fullPath);
        return {
          name: entry.name,
          relativePath: entry.relativePath,
          isDirectory: false,
          size: info.size,
          updatedAt: info.mtimeMs,
        };
      } catch {
        // 无权限 / 文件被占用：跳过，不影响其它文档
        return null;
      }
    },
  );

  const documents: KnowledgeDocument[] = [];
  let totalBytes = 0;
  let latestUpdatedAt = 0;
  for (const document of scanned) {
    if (!document) continue;
    documents.push(document);
    totalBytes += document.size;
    latestUpdatedAt = Math.max(latestUpdatedAt, document.updatedAt);
  }

  return {
    documents,
    documentCount: documents.length,
    totalBytes,
    latestUpdatedAt,
  };
}

function toAsset(
  slug: string,
  dir: string,
  meta: KnowledgeMeta,
  scan: ScanResult,
): KnowledgeBaseAsset {
  return {
    id: `knowledge:${slug}`,
    slug,
    name: meta.name,
    description: meta.description,
    path: dir,
    documentCount: scan.documentCount,
    totalBytes: scan.totalBytes,
    updatedAt: Math.max(meta.updatedAt, scan.latestUpdatedAt),
  };
}

function toMetaAsset(
  slug: string,
  dir: string,
  meta: KnowledgeMeta,
): KnowledgeBaseMetaAsset {
  return {
    id: `knowledge:${slug}`,
    slug,
    name: meta.name,
    description: meta.description,
    path: dir,
    updatedAt: meta.updatedAt,
  };
}

/**
 * 知识库列表的短缓存。
 *
 * 完整列表需要递归统计文档数与总大小；一次页面操作往往会连续调用
 * listKnowledgeBases / getKnowledgeBase / listKnowledgeFiles，
 * 没有缓存时会重复扫描同一批目录。1 秒窗口足以合并这些调用，
 * 又不会让外部新增的文件长时间不可见。
 *
 * 只需要 id / 名称 / 路径的入口（按 id 定位）走轻量缓存
 * metaListCache：只读根目录与 .kb.json，不递归扫描文档。
 */
const LIST_CACHE_MS = 1000;
const listCache = createCachedList(LIST_CACHE_MS, scanKnowledgeBases);
const metaListCache = createCachedList(LIST_CACHE_MS, scanKnowledgeBaseMeta);

/**
 * 文档相对路径缓存：scanKnowledgeBases 本身已经遍历出每个知识库的文件清单，
 * 运行时解析 / 列表页紧接着取文件清单时直接复用，不必再递归扫一遍磁盘。
 */
const documentFilesCache = new Map<
  string,
  { at: number; files: string[] }
>();
const DOCUMENT_FILES_CACHE_MAX = 64;

function documentFilesCacheKey(id: string, path: string): string {
  return `${id}\u0000${path}`;
}

function rememberDocumentFiles(id: string, path: string, files: string[]): void {
  documentFilesCache.delete(documentFilesCacheKey(id, path));
  documentFilesCache.set(documentFilesCacheKey(id, path), {
    at: Date.now(),
    files,
  });
  while (documentFilesCache.size > DOCUMENT_FILES_CACHE_MAX) {
    const oldest = documentFilesCache.keys().next().value;
    if (oldest === undefined) break;
    documentFilesCache.delete(oldest);
  }
}

function invalidateKnowledgeBaseCache(): void {
  listCache.invalidate();
  metaListCache.invalidate();
  documentFilesCache.clear();
}

/** 手动排序优先；未记录顺序的条目排在已排序条目之后，按名称兜底 */
async function sortByOrder<T extends { slug: string; name: string }>(
  items: T[],
): Promise<T[]> {
  const order = await readOrderFile();
  const rank = new Map(order.map((slug, index) => [slug, index]));
  return items.sort((a, b) => {
    const ra = rank.get(a.slug);
    const rb = rank.get(b.slug);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return a.name.localeCompare(b.name, "zh-CN");
  });
}

async function scanKnowledgeBases(): Promise<KnowledgeBaseAsset[]> {
  await mkdir(KNOWLEDGE_ROOT, { recursive: true });

  let entries;
  try {
    entries = await readdir(KNOWLEDGE_ROOT, { withFileTypes: true });
  } catch {
    return [];
  }

  const dirs = entries.filter(
    (entry) => entry.isDirectory() && !entry.name.startsWith("."),
  );
  const scanned = await mapWithConcurrency(
    dirs,
    SCAN_CONCURRENCY,
    async (entry): Promise<KnowledgeBaseAsset | null> => {
      const dir = join(KNOWLEDGE_ROOT, entry.name);
      try {
        const info = await stat(dir);
        const meta = await readMeta(dir, entry.name, info.mtimeMs);
        const scan = await scanDocuments(dir);
        const asset = toAsset(entry.name, dir, meta, scan);
        rememberDocumentFiles(
          asset.id,
          asset.path,
          scan.documents.map((document) => document.relativePath),
        );
        return asset;
      } catch {
        // 单个知识库损坏不影响其它条目
        return null;
      }
    },
  );
  const result = scanned.filter(
    (asset): asset is KnowledgeBaseAsset => asset !== null,
  );
  return sortByOrder(result);
}

/** 轻量扫描：只读根目录与每个知识库的 .kb.json，不做递归文档扫描 */
async function scanKnowledgeBaseMeta(): Promise<KnowledgeBaseMetaAsset[]> {
  await mkdir(KNOWLEDGE_ROOT, { recursive: true });

  let entries;
  try {
    entries = await readdir(KNOWLEDGE_ROOT, { withFileTypes: true });
  } catch {
    return [];
  }

  const dirs = entries.filter(
    (entry) => entry.isDirectory() && !entry.name.startsWith("."),
  );
  const scanned = await mapWithConcurrency(
    dirs,
    SCAN_CONCURRENCY,
    async (entry): Promise<KnowledgeBaseMetaAsset | null> => {
      const dir = join(KNOWLEDGE_ROOT, entry.name);
      try {
        const info = await stat(dir);
        const meta = await readMeta(dir, entry.name, info.mtimeMs);
        return toMetaAsset(entry.name, dir, meta);
      } catch {
        // 单个知识库损坏不影响其它条目
        return null;
      }
    },
  );
  const result = scanned.filter(
    (asset): asset is KnowledgeBaseMetaAsset => asset !== null,
  );
  return sortByOrder(result);
}

export function listKnowledgeBaseMeta(): Promise<KnowledgeBaseMetaAsset[]> {
  return metaListCache.get();
}

/** 按 id 取轻量元信息（只读 .kb.json，不做文档递归扫描） */
export async function getKnowledgeBaseMeta(
  id: string,
): Promise<KnowledgeBaseMetaAsset | null> {
  return (
    (await listKnowledgeBaseMeta()).find((asset) => asset.id === id) ?? null
  );
}

/**
 * 按传入顺序持久化知识库列表顺序（传入 KnowledgeBaseAsset.id）。
 * ids 里的顺序会覆盖为新的展示顺序，重启后仍生效。
 */
export async function reorderKnowledgeBases(ids: string[]): Promise<boolean> {
  const slugs: string[] = [];
  for (const id of ids) {
    const slug = id.startsWith("knowledge:") ? id.slice("knowledge:".length) : id;
    // slug 会写进顺序文件并参与目录拼接：拒绝路径分隔符与特殊目录名
    if (!slug || /[\\/]/.test(slug) || slug === "." || slug === "..") {
      return false;
    }
    slugs.push(slug);
  }
  try {
    await writeOrderFile(slugs);
    invalidateKnowledgeBaseCache();
    return true;
  } catch {
    return false;
  }
}

export function listKnowledgeBases(): Promise<KnowledgeBaseAsset[]> {
  return listCache.get();
}

export async function getKnowledgeBase(
  id: string,
): Promise<KnowledgeBaseAsset | null> {
  return (await listKnowledgeBases()).find((asset) => asset.id === id) ?? null;
}

/** 运行时使用：递归列出某个知识库的全部文件相对路径 */
export async function listKnowledgeFilesForAsset(
  asset: Pick<KnowledgeBaseAsset, "id" | "path">,
): Promise<string[]> {
  const key = documentFilesCacheKey(asset.id, asset.path);
  const cached = documentFilesCache.get(key);
  if (cached && Date.now() - cached.at < LIST_CACHE_MS) {
    // LRU：命中后移到队尾
    documentFilesCache.delete(key);
    documentFilesCache.set(key, cached);
    return cached.files;
  }
  const scan = await scanDocuments(asset.path);
  const files = scan.documents.map((document) => document.relativePath);
  rememberDocumentFiles(asset.id, asset.path, files);
  return files;
}


/** 单层目录列表：供右侧文档表格使用 */
export async function listKnowledgeDocuments(
  id: string,
  subPath = "",
): Promise<KnowledgeDocument[]> {
  const asset = await getKnowledgeBaseMeta(id);
  if (!asset) return [];

  const dir = resolveRelative(asset.path, subPath);
  if (!dir) return [];
  if (!(await isInsideReal(asset.path, dir))) return [];

  let entries;
  try {
    const info = await stat(dir);
    if (!info.isDirectory()) return [];
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const scanned = await mapWithConcurrency(
    entries,
    SCAN_CONCURRENCY,
    async (entry): Promise<KnowledgeDocument | null> => {
      if (entry.name.startsWith(".")) return null;
      if (entry.isSymbolicLink()) return null;

      const full = join(dir, entry.name);
      const relativePath = toPosix(relative(asset.path, full));

      if (entry.isDirectory()) {
        return {
          name: entry.name,
          relativePath,
          isDirectory: true,
          size: 0,
          updatedAt: 0,
        };
      }

      if (!entry.isFile()) return null;

      try {
        const info = await stat(full);
        return {
          name: entry.name,
          relativePath,
          isDirectory: false,
          size: info.size,
          updatedAt: info.mtimeMs,
        };
      } catch {
        // 忽略读不到的文件
        return null;
      }
    },
  );

  return scanned
    .filter((document): document is KnowledgeDocument => document !== null)
    .sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name, "zh-CN");
    });
}

// ============================================================================
// 新建 / 更新 / 删除
// ============================================================================

/** 校验展示名；返回错误文案，合法时返回 null */
function validateName(name: string): string | null {
  if (!name.trim()) return t("assets.main.kb.nameEmpty");
  if (name.trim().length > 80) return t("assets.main.kb.nameTooLong");
  if (/[\\/:*?"<>|\u0000-\u001f]/.test(name)) {
    return t("assets.main.kb.nameInvalidChars");
  }
  return null;
}

/** 展示名 → 目录名：保留中文，替换 Windows 非法字符 */
function toFolderName(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 80);
  if (!cleaned) return `kb-${Date.now().toString(36)}`;
  // Windows 保留设备名
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(cleaned)) {
    return `kb-${cleaned}`;
  }
  return cleaned;
}

function uniqueFolderName(base: string): string {
  let name = base;
  let index = 2;
  while (existsSync(join(KNOWLEDGE_ROOT, name))) {
    name = `${base}-${index}`;
    index += 1;
  }
  return name;
}

export async function createKnowledgeBase(
  name: string,
  description: string,
): Promise<KnowledgeWriteResult> {
  const trimmed = name.trim();
  const invalid = validateName(trimmed);
  if (invalid) return { ok: false, error: invalid };

  const existing = await listKnowledgeBaseMeta();
  if (
    existing.some(
      (asset) => asset.name.toLowerCase() === trimmed.toLowerCase(),
    )
  ) {
    return {
      ok: false,
      error: t("assets.main.kb.duplicate", { name: trimmed }),
    };
  }

  try {
    await mkdir(KNOWLEDGE_ROOT, { recursive: true });
    const slug = uniqueFolderName(toFolderName(trimmed));
    const dir = join(KNOWLEDGE_ROOT, slug);
    await mkdir(dir, { recursive: true });

    const now = Date.now();
    const meta: KnowledgeMeta = {
      name: trimmed,
      description: description.trim(),
      createdAt: now,
      updatedAt: now,
    };
    await writeFileAtomic(
      join(dir, META_FILE),
      `${JSON.stringify(meta, null, 2)}\n`,
    );
    // 新知识库排在最前：写入顺序文件头部，已有条目相对顺序不变
    const order = await readOrderFile();
    await writeOrderFile([
      slug,
      ...order.filter((item) => item !== slug),
    ]).catch(() => {
      // 顺序文件写入失败不影响创建：该知识库落到未排序组，按名称兜底
    });
    invalidateKnowledgeBaseCache();

    return {
      ok: true,
      asset: toAsset(slug, dir, meta, {
        documents: [],
        documentCount: 0,
        totalBytes: 0,
        latestUpdatedAt: 0,
      }),
    };
  } catch (err) {
    return {
      ok: false,
      error: errorMessage(err),
    };
  }
}

export async function updateKnowledgeBase(
  id: string,
  name: string,
  description: string,
): Promise<KnowledgeWriteResult> {
  const asset = await getKnowledgeBase(id);
  if (!asset) return { ok: false, error: t("assets.main.kb.notFound") };

  const trimmed = name.trim();
  const invalid = validateName(trimmed);
  if (invalid) return { ok: false, error: invalid };

  const duplicate = (await listKnowledgeBases()).find(
    (item) =>
      item.id !== id && item.name.toLowerCase() === trimmed.toLowerCase(),
  );
  if (duplicate) {
    return {
      ok: false,
      error: t("assets.main.kb.duplicate", { name: trimmed }),
    };
  }

  try {
    const current = await readMeta(asset.path, asset.slug, asset.updatedAt);
    const meta: KnowledgeMeta = {
      ...current,
      name: trimmed,
      description: description.trim(),
      updatedAt: Date.now(),
    };
    await writeFileAtomic(
      join(asset.path, META_FILE),
      `${JSON.stringify(meta, null, 2)}\n`,
    );
    invalidateKnowledgeBaseCache();

    return { ok: true, asset: { ...asset, ...meta } };
  } catch (err) {
    return {
      ok: false,
      error: errorMessage(err),
    };
  }
}

export async function deleteKnowledgeBase(
  id: string,
): Promise<boolean> {
  const asset = await getKnowledgeBaseMeta(id);
  if (!asset) return false;
  try {
    await rm(asset.path, { recursive: true, force: true });
    // 顺手清掉顺序文件里的条目，避免残留；失败不影响删除结果
    const order = await readOrderFile();
    if (order.includes(asset.slug)) {
      await writeOrderFile(order.filter((item) => item !== asset.slug)).catch(
        () => {},
      );
    }
    invalidateKnowledgeBaseCache();
    return true;
  } catch {
    return false;
  }
}

// ============================================================================
// 文件夹与文档
// ============================================================================

export async function createKnowledgeFolder(
  id: string,
  parentPath: string,
  name: string,
): Promise<boolean> {
  const asset = await getKnowledgeBaseMeta(id);
  if (!asset) return false;

  const trimmed = name.trim();
  if (
    !trimmed ||
    trimmed.startsWith(".") ||
    trimmed.length > 80 ||
    /[\\/:*?"<>|\u0000-\u001f]/.test(trimmed)
  ) {
    return false;
  }

  const parent = resolveRelative(asset.path, parentPath);
  if (!parent || !(await isInsideReal(asset.path, parent))) return false;

  const folderName = toFolderName(trimmed);
  const target = join(parent, folderName);

  try {
    const info = await stat(parent);
    if (!info.isDirectory()) return false;
    if (existsSync(target)) return false;
    await mkdir(target, { recursive: false });
    // 列表缓存里带文档数，新建文件夹后必须失效，否则左栏数量要等 1 秒才更新
    invalidateKnowledgeBaseCache();
    return true;
  } catch {
    return false;
  }
}

/** 同名文件自动加 (2)、(3)……避免覆盖用户已有资料 */
function uniqueFileName(
  originalName: string,
  used: Set<string>,
): string {
  const ext = extname(originalName);
  const base = basename(originalName, ext);
  let candidate = originalName;
  let index = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${base} (${index})${ext}`;
    index += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/** 同名文件夹加 (2)、(3)……仅在对方是文件时使用；文件夹之间按合并处理 */
function uniqueDirectoryName(
  originalName: string,
  used: Set<string>,
): string {
  let candidate = originalName;
  let index = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${originalName} (${index})`;
    index += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/** 一次上传的累积结果；文件与文件夹两种入口共用 */
interface ImportStats {
  uploaded: KnowledgeDocument[];
  warnings: string[];
  /** 新建的目录数：上传空文件夹也算成功，只是没有文件 */
  createdDirs: number;
}

/**
 * 复制单个文件到目标目录。
 *
 * 同名文件自动加序号，绝不覆盖用户已有资料；单个文件失败只写 warning，
 * 不中断整批上传。
 */
async function copyFileIntoKnowledge(options: {
  asset: KnowledgeBaseLocation;
  source: string;
  targetDir: string;
  used: Set<string>;
  stats: ImportStats;
}): Promise<void> {
  const { asset, source, targetDir, used, stats } = options;
  const sourceName = basename(source);

  try {
    const info = await stat(source);
    if (!info.isFile()) {
      stats.warnings.push(
        t("assets.main.kb.warnNotFile", { name: sourceName }),
      );
      return;
    }
    if (info.size > MAX_FILE_BYTES) {
      stats.warnings.push(
        t("assets.main.kb.warnTooLarge", { name: sourceName }),
      );
      return;
    }

    const targetName = uniqueFileName(sourceName, used);
    if (targetName !== sourceName) {
      stats.warnings.push(
        t("assets.main.kb.warnRenamed", {
          name: sourceName,
          target: targetName,
        }),
      );
    }

    const target = join(targetDir, targetName);
    await copyFile(source, target);

    const copied = await stat(target);
    const document: KnowledgeDocument = {
      name: targetName,
      relativePath: toPosix(relative(asset.path, target)),
      isDirectory: false,
      size: copied.size,
      updatedAt: copied.mtimeMs,
    };
    stats.uploaded.push(document);
  } catch (err) {
    stats.warnings.push(
      t("assets.main.kb.warnEntry", {
        name: sourceName,
        error: errorMessage(err),
      }),
    );
  }
}

/**
 * 递归复制一个目录到知识库内，保留相对层级。
 *
 * - 同名文件夹合并（再次上传同一份资料不会产生重复目录）；
 * - 同名文件仍按序号改名，不覆盖已有文件；
 * - 跳过隐藏项与符号链接，与知识库扫描口径一致；
 * - 深度 / 文件数超过知识库扫描上限时停止并写 warning，避免异常目录拖垮主进程。
 */
async function copyDirectoryIntoKnowledge(options: {
  asset: KnowledgeBaseLocation;
  sourceDir: string;
  targetDir: string;
  stats: ImportStats;
  depth: number;
  label: string;
}): Promise<void> {
  const { asset, sourceDir, targetDir, stats, depth, label } = options;

  if (depth > MAX_SCAN_DEPTH) {
    stats.warnings.push(
      t("assets.main.kb.warnDepth", { name: label, depth: MAX_SCAN_DEPTH }),
    );
    return;
  }

  let entries;
  try {
    entries = await readdir(sourceDir, { withFileTypes: true });
  } catch (err) {
    stats.warnings.push(
      t("assets.main.kb.warnEntry", { name: label, error: errorMessage(err) }),
    );
    return;
  }

  const used = new Set(
    (await readdir(targetDir)).map((name) => name.toLowerCase()),
  );

  for (const entry of entries) {
    if (stats.uploaded.length >= MAX_SCAN_FILES) {
      stats.warnings.push(
        t("assets.main.kb.warnFileLimit", { limit: MAX_SCAN_FILES }),
      );
      return;
    }
    // 与 scanDocuments 一致：隐藏项与符号链接不进入知识库
    if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;

    const source = join(sourceDir, entry.name);

    if (entry.isDirectory()) {
      const existing = join(targetDir, entry.name);
      const existingInfo = await stat(existing).catch(() => null);
      let targetName = entry.name;
      let created = false;
      if (existingInfo?.isDirectory()) {
        // 同名目录合并，递归内容继续按同名规则处理
      } else if (existingInfo) {
        targetName = uniqueDirectoryName(entry.name, used);
        created = true;
        stats.warnings.push(
          t("assets.main.kb.warnDirRenamed", {
            name: entry.name,
            target: targetName,
          }),
        );
      } else {
        used.add(entry.name.toLowerCase());
        created = true;
      }

      const childTarget = join(targetDir, targetName);
      try {
        await mkdir(childTarget, { recursive: true });
        if (created) stats.createdDirs += 1;
        await copyDirectoryIntoKnowledge({
          asset,
          sourceDir: source,
          targetDir: childTarget,
          stats,
          depth: depth + 1,
          label: entry.name,
        });
      } catch (err) {
        stats.warnings.push(
          t("assets.main.kb.warnEntry", {
            name: entry.name,
            error: errorMessage(err),
          }),
        );
      }
      continue;
    }

    if (entry.isFile()) {
      await copyFileIntoKnowledge({ asset, source, targetDir, used, stats });
    }
  }
}

/** 上传入口的公共前置校验：知识库存在、父目录在库内且可读 */
async function prepareImport(
  id: string,
  parentPath: string,
): Promise<
  | { ok: true; asset: KnowledgeBaseLocation; parent: string; used: Set<string> }
  | { ok: false; result: KnowledgeUploadResult }
> {
  const asset = await getKnowledgeBaseMeta(id);
  if (!asset) {
    return {
      ok: false,
      result: {
        ok: false,
        uploaded: [],
        warnings: [],
        error: t("assets.main.kb.notFound"),
      },
    };
  }

  const parent = resolveRelative(asset.path, parentPath);
  if (!parent || !(await isInsideReal(asset.path, parent))) {
    return {
      ok: false,
      result: {
        ok: false,
        uploaded: [],
        warnings: [],
        error: t("assets.main.kb.targetOutside"),
      },
    };
  }

  try {
    const used = new Set(
      (await readdir(parent)).map((name) => name.toLowerCase()),
    );
    return { ok: true, asset, parent, used };
  } catch {
    return {
      ok: false,
      result: {
        ok: false,
        uploaded: [],
        warnings: [],
        error: t("assets.main.kb.targetMissing"),
      },
    };
  }
}

/** 汇总结果：至少一个成功才 ok；部分失败通过 warnings 返回 */
function finishImport(stats: ImportStats, emptyError: string): KnowledgeUploadResult {
  if (stats.uploaded.length === 0 && stats.createdDirs === 0) {
    return {
      ok: false,
      uploaded: stats.uploaded,
      warnings: stats.warnings,
      error: stats.warnings.join(t("assets.main.listSep")) || emptyError,
    };
  }

  invalidateKnowledgeBaseCache();
  return { ok: true, uploaded: stats.uploaded, warnings: stats.warnings };
}

/**
 * 把若干外部文件复制进知识库的当前文件夹。
 * 接受任意格式；同名自动改名；部分失败时通过 warnings 返回。
 */
export async function importKnowledgeFiles(
  id: string,
  parentPath: string,
  filePaths: string[],
): Promise<KnowledgeUploadResult> {
  const prepared = await prepareImport(id, parentPath);
  if (!prepared.ok) return prepared.result;

  const stats: ImportStats = {
    uploaded: [],
    warnings: [],
    createdDirs: 0,
  };
  for (const source of filePaths) {
    if (stats.uploaded.length >= MAX_SCAN_FILES) {
      stats.warnings.push(
        t("assets.main.kb.warnFileLimit", { limit: MAX_SCAN_FILES }),
      );
      break;
    }
    await copyFileIntoKnowledge({
      asset: prepared.asset,
      source,
      targetDir: prepared.parent,
      used: prepared.used,
      stats,
    });
  }

  return finishImport(stats, t("assets.main.kb.noFiles"));
}

/**
 * 把若干外部文件夹递归复制进知识库的当前文件夹，保留目录结构。
 *
 * 目标位置会创建与被选文件夹同名的子目录；同名目录合并，同名文件加序号。
 * 返回结构与文件上传一致，调用方可以复用同一套提示。
 */
export async function importKnowledgeFolders(
  id: string,
  parentPath: string,
  folderPaths: string[],
): Promise<KnowledgeUploadResult> {
  const prepared = await prepareImport(id, parentPath);
  if (!prepared.ok) return prepared.result;

  const stats: ImportStats = {
    uploaded: [],
    warnings: [],
    createdDirs: 0,
  };

  for (const sourceDir of folderPaths) {
    const sourceName = basename(sourceDir);

    try {
      const info = await stat(sourceDir);
      if (!info.isDirectory()) {
        stats.warnings.push(
          t("assets.main.kb.warnNotDir", { name: sourceName }),
        );
        continue;
      }

      // 源目录与知识库目录重叠时，递归复制会把目标目录再次扫进源目录，
      // 直到深度上限才停止；直接拒绝，提示用户换个来源。
      if (
        (await isInsideReal(prepared.asset.path, sourceDir)) ||
        (await isInsideReal(sourceDir, prepared.asset.path))
      ) {
        stats.warnings.push(
          t("assets.main.kb.warnBadSource", { name: sourceName }),
        );
        continue;
      }

      const existing = join(prepared.parent, sourceName);
      const existingInfo = await stat(existing).catch(() => null);
      let targetName = sourceName;
      if (existingInfo?.isDirectory()) {
        stats.warnings.push(
          t("assets.main.kb.warnDirMerged", { name: sourceName }),
        );
      } else if (existingInfo) {
        targetName = uniqueDirectoryName(sourceName, prepared.used);
        stats.warnings.push(
          t("assets.main.kb.warnDirSaved", {
            name: sourceName,
            target: targetName,
          }),
        );
      } else {
        prepared.used.add(sourceName.toLowerCase());
      }
      const created = !existingInfo?.isDirectory();

      const targetDir = join(prepared.parent, targetName);
      await mkdir(targetDir, { recursive: true });
      if (created) stats.createdDirs += 1;
      const beforeFiles = stats.uploaded.length;
      const beforeDirs = stats.createdDirs;
      await copyDirectoryIntoKnowledge({
        asset: prepared.asset,
        sourceDir,
        targetDir,
        stats,
        depth: 1,
        label: sourceName,
      });
      if (
        stats.uploaded.length === beforeFiles &&
        stats.createdDirs === beforeDirs
      ) {
        stats.warnings.push(
          t("assets.main.kb.warnDirEmpty", { name: sourceName }),
        );
      }
    } catch (err) {
      stats.warnings.push(
      t("assets.main.kb.warnEntry", {
        name: sourceName,
        error: errorMessage(err),
      }),
    );
    }
  }

  return finishImport(stats, t("assets.main.kb.noDirs"));
}

export async function deleteKnowledgeDocuments(
  id: string,
  paths: string[],
): Promise<boolean> {
  const asset = await getKnowledgeBaseMeta(id);
  if (!asset || paths.length === 0) return false;

  let ok = true;
  for (const relativePath of paths) {
    const target = resolveRelative(asset.path, relativePath);
    // 根目录本身不允许删除
    if (!target || target === resolve(asset.path)) {
      ok = false;
      continue;
    }
    if (!(await isInsideReal(asset.path, target))) {
      ok = false;
      continue;
    }

    try {
      await rm(target, { recursive: true, force: true });
    } catch {
      ok = false;
    }
  }
  invalidateKnowledgeBaseCache();
  return ok;
}

// ============================================================================
// 预览
// ============================================================================

export async function readKnowledgeDocument(
  id: string,
  relativePath: string,
): Promise<KnowledgeDocumentContent | null> {
  const asset = await getKnowledgeBaseMeta(id);
  if (!asset) return null;

  const target = resolveRelative(asset.path, relativePath);
  if (!target || !(await isInsideReal(asset.path, target))) return null;

  // 二进制文件没有可读的 UTF-8 正文，预览走「用系统程序打开」
  if (!isTextFile(target)) return null;

  const snapshot = await readTextFileLimited(target, PREVIEW_MAX_BYTES);
  if (!snapshot) return null;

  return {
    content: snapshot.content,
    size: snapshot.size,
    updatedAt: snapshot.updatedAt,
    truncated: snapshot.truncated,
  };
}

/**
 * 保存知识库里的文本文件。
 *
 * 只允许覆盖已存在的文本类文件：路径必须在知识库内，
 * 写入后更新知识库统计缓存。
 */
export async function writeKnowledgeDocument(
  id: string,
  relativePath: string,
  content: string,
): Promise<KnowledgeDocumentWriteResult> {
  const asset = await getKnowledgeBaseMeta(id);
  if (!asset) return { ok: false, error: t("assets.main.kb.notFound") };

  const target = resolveRelative(asset.path, relativePath);
  if (!target || !(await isInsideReal(asset.path, target))) {
    return { ok: false, error: t("assets.main.kb.badDocPath") };
  }

  let info;
  try {
    info = await stat(target);
  } catch {
    return { ok: false, error: t("assets.main.kb.docNotFound") };
  }
  if (!info.isFile() || !isTextFile(target)) {
    return { ok: false, error: t("assets.main.kb.textOnly") };
  }

  const written = await writeTextFileLimited(
    target,
    content,
    MAX_FILE_BYTES,
    t("assets.main.kb.docTooLarge"),
  );
  if (!written.ok) return written;

  const updated = await stat(target);
  invalidateKnowledgeBaseCache();

  return {
    ok: true,
    document: {
      content,
      size: updated.size,
      updatedAt: updated.mtimeMs,
      truncated: false,
    },
  };
}

/** 返回文档的绝对路径；供「用系统程序打开」使用 */
export async function resolveDocumentPath(
  id: string,
  relativePath: string,
): Promise<string | null> {
  const asset = await getKnowledgeBaseMeta(id);
  if (!asset) return null;
  const target = resolveRelative(asset.path, relativePath);
  if (!target || !(await isInsideReal(asset.path, target))) return null;
  return target;
}
