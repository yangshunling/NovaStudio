/**
 * 文件树搜索命中的扁平结果列表。
 *
 * 工作区页 FilesTab 与右侧 WorkspacePanel 共用：点击目录跳到该目录并清空
 * 搜索，点击文件直接打开；结果超过上限时给出截断提示。
 */

import type { FileEntry } from "@shared/types";
import { useT } from "../../i18n";
import { FileTypeIcon } from "../ui/FileTypeIcon";
import { FolderTypeIcon } from "../ui/FolderTypeIcon";
import { SEARCH_RESULT_LIMIT } from "./file-tree/useFileTree";

export function FileSearchResults({
  results,
  query,
  onRevealDirectory,
  onOpenFile,
}: {
  results: FileEntry[];
  query: string;
  onRevealDirectory: (relativePath: string) => void;
  onOpenFile: (entry: FileEntry) => void;
}) {
  const t = useT();
  if (results.length === 0) {
    return (
      <div className="px-3 py-8 text-center ui-type-sub text-text-muted">
        {t("workspaces.files.filterEmpty", { query: query.trim() })}
      </div>
    );
  }
  return (
    <>
      <div role="list" className="space-y-0.5">
        {results.slice(0, SEARCH_RESULT_LIMIT).map((entry) => (
          <button
            key={entry.relativePath}
            type="button"
            role="listitem"
            title={entry.relativePath}
            onClick={() => {
              if (entry.isDirectory) onRevealDirectory(entry.relativePath);
              else onOpenFile(entry);
            }}
            className="ui-clickable flex h-control-sm w-full items-center gap-1.5 rounded-md px-2 text-left ui-type-body text-text-secondary transition-colors hover:bg-surface-hover hover:text-text"
          >
            {entry.isDirectory ? (
              <FolderTypeIcon />
            ) : (
              <FileTypeIcon name={entry.name} />
            )}
            <span className="min-w-0 max-w-[45%] shrink-0 truncate">
              {entry.name}
            </span>
            <span className="min-w-0 flex-1 truncate ui-type-sub text-text-muted">
              {entry.relativePath}
            </span>
          </button>
        ))}
      </div>
      {results.length > SEARCH_RESULT_LIMIT && (
        <div className="px-3 py-1.5 ui-type-sub text-text-muted">
          {t("workspaces.files.filterTruncated", {
            shown: SEARCH_RESULT_LIMIT,
            total: results.length,
          })}
        </div>
      )}
    </>
  );
}
