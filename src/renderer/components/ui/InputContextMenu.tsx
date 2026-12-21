/**
 * 输入框横排右键编辑菜单
 *
 * 会话输入框、工作区提交信息等可编辑文本框共用：接管原生右键菜单，
 * 弹出横排的「复制 / 剪切 / 粘贴 / 全选」浮层。编辑动作经主进程
 * WebContents 原生命令执行，粘贴事件、图片粘贴与撤销栈和快捷键一致。
 *
 *   const { onContextMenu, contextMenu } = useInputContextMenu(ref);
 *   <TextArea ref={ref} onContextMenu={onContextMenu} />
 *   {contextMenu}
 */

import { useCallback } from "react";
import type { MouseEvent as ReactMouseEvent, RefObject } from "react";
import { ClipboardPaste, Copy, Scissors, TextSelect } from "lucide-react";
import { useT } from "../../i18n";
import { ipc } from "../../lib/ipc";
import { useContextMenu } from "../../hooks/useContextMenu";
import { MenuPanel, MenuToolbarItem } from "./Menu";

type EditableElement = HTMLTextAreaElement | HTMLInputElement;
type EditCommand = "paste" | "copy" | "cut" | "selectAll";

export function useInputContextMenu(
  targetRef: RefObject<EditableElement | null>,
) {
  const t = useT();
  const { menu, openAt, close } = useContextMenu<{ hasSelection: boolean }>();

  const runCommand = useCallback(
    (command: EditCommand) => {
      close();
      // 等菜单卸载并把焦点交还输入框后，再执行原生编辑命令
      requestAnimationFrame(() => {
        const target = targetRef.current;
        if (!target) return;
        target.focus();
        void ipc.editCommand(command);
      });
    },
    [close, targetRef],
  );

  const onContextMenu = useCallback(
    (event: ReactMouseEvent<EditableElement>) => {
      const target = event.currentTarget;
      const hasSelection =
        target.value
          .slice(target.selectionStart ?? 0, target.selectionEnd ?? 0)
          .trim().length > 0;
      openAt({ hasSelection }, event);
    },
    [openAt],
  );

  const contextMenu = menu ? (
    <MenuPanel x={menu.x} y={menu.y} horizontal onClose={close}>
      {menu.value.hasSelection && (
        <>
          <MenuToolbarItem
            icon={Copy}
            label={t("shell.main.contextMenu.copy")}
            onClick={() => runCommand("copy")}
          />
          <MenuToolbarItem
            icon={Scissors}
            label={t("shell.main.contextMenu.cut")}
            onClick={() => runCommand("cut")}
          />
        </>
      )}
      <MenuToolbarItem
        icon={ClipboardPaste}
        label={t("shell.main.contextMenu.paste")}
        onClick={() => runCommand("paste")}
      />
      <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-border" />
      <MenuToolbarItem
        icon={TextSelect}
        label={t("shell.main.contextMenu.selectAll")}
        onClick={() => runCommand("selectAll")}
      />
    </MenuPanel>
  ) : null;

  return { onContextMenu, contextMenu };
}
