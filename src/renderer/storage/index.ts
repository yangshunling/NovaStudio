/**
 * 渲染进程持久化存储（localStorage 封装）
 *
 * 规则：
 * - 所有 localStorage 读写统一走这里；错误一次性处理，调用方不写 try/catch
 * - key 常量集中在本文件，避免散落各处硬编码；需要动态 key 的场景
 *   （per-project / per-group）在调用方先拼好再传入 key
 * - 值按"能 JSON 序列化"处理：字符串 / 数字 / 布尔 / Set / 数组 / 对象都走 JSON
 * - 不存敏感数据；localStorage 是明文且同 origin 共享
 */

// ============================================================================
// key 常量清单（集中声明，便于重构时 grep）
// ============================================================================

/** 右侧工作区面板是否展开（布尔，0/1） */
export const KEY_SHOW_WORKSPACE = "nova-show-workspace";
/** 右侧工作区面板宽度（像素数） */
export const KEY_WORKSPACE_WIDTH = "nova-workspace-width";
/** 文件树宽度（像素数） */
export const KEY_FILES_TREE_WIDTH = "nova-files-tree-width";
/** Git 面板分组折叠状态（Set<string>） */
export const KEY_GIT_COLLAPSED_GROUPS = "nova-git-collapsed-groups";
/** 工作区文件树展开状态前缀（拼上 source + projectId 得到完整 key） */
export const KEY_PREFIX_TREE_EXPANSION = "nova:tree-expanded:";
/** 输入框发送历史（全局单 key，JSON 字符串数组） */
export const KEY_PREFIX_INPUT_HISTORY = "nova-prompt-history";
/** 文件标签页打开记录前缀（拼上 projectId） */
export const KEY_PREFIX_FILES_OPEN_TABS = "nova-files-open-tabs";
/** Git 提交草稿前缀（拼上 projectId） */
export const KEY_PREFIX_GIT_COMMIT_DRAFT = "nova-git-commit-draft";
/** 皮肤 id（字符串） */
export const KEY_SKIN = "nova-skin";
/** 周报自定义输出格式（JSON：{ mode, template }） */
export const KEY_WEEKLY_REPORT_FORMAT = "nova-weekly-report-format";

// ============================================================================
// 底层原子读写
// ============================================================================

/** 读字符串；key 不存在或解析失败时返回 defaultValue（不抛错） */
export function readString(key: string, defaultValue = ""): string {
  try {
    const raw = localStorage.getItem(key);
    return raw ?? defaultValue;
  } catch {
    return defaultValue;
  }
}

/** 读布尔（"1"/"true"/JSON true 都算 true） */
export function readBoolean(key: string, defaultValue = false): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return defaultValue;
    if (raw === "1" || raw === "true") return true;
    if (raw === "0" || raw === "false") return false;
    return defaultValue;
  } catch {
    return defaultValue;
  }
}

/** 读数字；无效值回退 defaultValue */
export function readNumber(key: string, defaultValue: number | null = null): number | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return defaultValue;
    const n = Number(raw);
    return Number.isFinite(n) ? n : defaultValue;
  } catch {
    return defaultValue;
  }
}

/** 读 JSON；key 不存在或解析失败时返回 defaultValue */
export function readJson<T>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return defaultValue;
    return JSON.parse(raw) as T;
  } catch {
    return defaultValue;
  }
}

/** 读 Set（存 JSON 数组） */
export function readSet<T>(key: string, defaultValue: Set<T> = new Set<T>()): Set<T> {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return defaultValue;
    const arr = JSON.parse(raw) as T[];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return defaultValue;
  }
}

/** 写字符串；存储不可用时静默忽略 */
export function writeString(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // QuotaExceededError / SecurityError：静默忽略，调用方已持有当前状态
  }
}

/** 写布尔 */
export function writeBoolean(key: string, value: boolean): void {
  writeString(key, value ? "1" : "0");
}

/** 写数字 */
export function writeNumber(key: string, value: number): void {
  writeString(key, String(value));
}

/** 写 JSON（含数组/对象/Set） */
export function writeJson<T>(key: string, value: T): void {
  writeString(key, JSON.stringify(value));
}

/** 写 Set */
export function writeSet<T>(key: string, value: Set<T>): void {
  writeJson(key, [...value]);
}

/** 删除 key；key 不存在时静默忽略 */
export function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // 同 writeString，静默忽略
  }
}

