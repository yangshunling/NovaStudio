/**
 * 文件修改的三态确认框
 *
 * 切换 / 关闭标签时如果文件有未保存内容，提供「保存并关闭 / 不保存 / 取消」
 * 三个出口，而不是只让用户在「放弃」与「取消」之间二选一。
 * 用命令式 API（openFileChangeDialog）挂载，便于 lib/file-dirty 在切换标签、
 * 关闭标签、批量关闭等非组件流程里统一调用。
 */

import { createRoot } from "react-dom/client";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Button } from "../ui/Button";
import { useT } from "../../i18n";

export type FileChangeAction = "save" | "discard" | "cancel";

export interface FileChangeDialogTab {
  id: string;
  name: string;
  canSave: boolean;
}

function FileChangeDialog({
  tabs,
  onResult,
}: {
  tabs: FileChangeDialogTab[];
  onResult: (action: FileChangeAction) => void;
}) {
  const t = useT();
  const canSave = tabs.some((tab) => tab.canSave);
  const blocked = tabs.filter((tab) => !tab.canSave);
  const title =
    tabs.length === 1
      ? t("workspaces.fileChange.saveTitle", { name: tabs[0].name })
      : t("workspaces.fileChange.multiTitle", { count: tabs.length });

  return (
    <Dialog
      open
      onClose={() => onResult("cancel")}
      requestClose={() => onResult("cancel")}
      title={title}
      width="sm"
    >
      <p className="ui-type-item text-text-secondary">
        {t("workspaces.fileChange.description")}
      </p>
      {tabs.length > 1 && (
        <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-border bg-surface-2/50 px-3 py-2 ui-type-sub text-text-muted">
          {tabs.map((tab) => (
            <li key={tab.id} className="truncate">
              {tab.name}
              {!tab.canSave && t("workspaces.fileChange.cannotSaveInline")}
            </li>
          ))}
        </ul>
      )}
      {blocked.length > 0 && (
        <p className="mt-2 ui-type-sub text-text-muted">
          {t("workspaces.fileChange.blocked", {
            names: blocked
              .map((tab) => t("workspaces.fileChange.name", { name: tab.name }))
              .join(t("common.joiner")),
          })}
        </p>
      )}
      <DialogActions>
        <Button
          onClick={() => onResult("cancel")}
          autoFocus
        >
          {t("common.cancel")}
        </Button>
        <Button variant="danger" onClick={() => onResult("discard")}>
          {t("workspaces.fileChange.discard")}
        </Button>
        {canSave && blocked.length === 0 && (
          <Button variant="primary" onClick={() => onResult("save")}>
            {t("workspaces.fileChange.saveAndClose")}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

/** 打开三态确认框；调用方挂载的浮层栈会自动把 Esc 交给它处理 */
export function openFileChangeDialog(
  tabs: FileChangeDialogTab[],
): Promise<FileChangeAction> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  return new Promise<FileChangeAction>((resolve) => {
    let settled = false;
    const finish = (action: FileChangeAction) => {
      if (settled) return;
      settled = true;
      root.unmount();
      container.remove();
      resolve(action);
    };
    root.render(<FileChangeDialog tabs={tabs} onResult={finish} />);
  });
}
