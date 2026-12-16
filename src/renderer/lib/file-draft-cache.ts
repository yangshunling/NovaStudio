/**
 * 文件编辑草稿缓存
 *
 * 中心区只渲染活动文件标签，切换标签会让 `FilePreview` 卸载。把编辑草稿
 * 按标签 id 暂存，重新挂载时只要磁盘内容仍与保存基线一致就恢复，避免
 * 「打开终端 / 引用文件 / 切换会话」等入口静默丢掉未保存内容。
 *
 * 显式放弃修改或关闭标签时由调用方清除，防止旧草稿在下次打开时复活。
 */

interface FileDraftCache {
  /** 当前编辑内容（LF 行尾） */
  draft: string;
  /** 最近一次读取 / 保存的内容，用于判断草稿是否仍基于同一版本 */
  savedContent: string;
  editing: boolean;
  /** 草稿所属文件；组件卸载后关窗确认仍能直接写回磁盘 */
  projectId?: string;
  relativePath?: string;
  /** 展示用文件名（关窗确认框里的「文件「xxx」」） */
  name?: string;
  /** 读取 / 上次保存时的 mtime，用于保存时的外部变更基线检测 */
  baseMtimeMs?: number;
}

const drafts = new Map<string, FileDraftCache>();

export function readFileDraft(tabId: string): FileDraftCache | undefined {
  return drafts.get(tabId);
}

export function writeFileDraft(tabId: string, value: FileDraftCache): void {
  drafts.set(tabId, value);
}

export function clearFileDraft(tabId: string): void {
  drafts.delete(tabId);
}
