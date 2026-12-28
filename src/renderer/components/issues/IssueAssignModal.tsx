/**
 * Issue 指派浮层 — 在点击的卡片标签当前位置弹出可搜索下拉
 *
 * 与新建 Issue 的执行人下拉保持同一套候选项与视觉：通用助手 + 已启用的
 * 数字员工（内部员工排在前面，附带所属部门与职位）；停用员工不进入候选项。
 * 浮层锚定在触发标签上，打开即聚焦搜索框，直接输入可过滤，选中后立即指派。
 */

import { useMemo, useRef, useState } from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { Command } from "cmdk";
import { FORM_INPUT_CLASS } from "../ui/Field";
import { FLOATING_SURFACE_CLASS } from "../ui/floatingStyles";
import { cn } from "../../lib/cn";
import { useIssueStore } from "../../stores/issues";
import { useAssigneeOptions } from "./useAssigneeOptions";
import type { Issue } from "@shared/types";
import { useT } from "../../i18n";

export function IssueAssignModal({
  issue,
  anchor,
  onClose,
}: {
  issue: Issue;
  /** 触发指派浮层的卡片标签元素：浮层贴着它的位置弹出 */
  anchor: HTMLElement;
  onClose: () => void;
}) {
  const t = useT();
  const assignIssue = useIssueStore((s) => s.assignIssue);
  const assigneeOptions = useAssigneeOptions();
  /** 候选项只有通用助手一项时，说明没有可用的数字员工 */
  const hasNoEmployees = assigneeOptions.length <= 1;

  const [query, setQuery] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  /** 虚拟锚点：指向卡片上的标签，让浮层出现在点击位置附近 */
  const virtualRef = useMemo(
    () => ({
      current: {
        getBoundingClientRect: () => anchor.getBoundingClientRect(),
      },
    }),
    [anchor],
  );

  const keyword = query.trim().toLowerCase();
  const visibleOptions = useMemo(() => {
    if (!keyword) return assigneeOptions;
    return assigneeOptions.filter(
      (option) =>
        (option.label ?? option.value).toLowerCase().includes(keyword) ||
        (option.description ?? "").toLowerCase().includes(keyword),
    );
  }, [assigneeOptions, keyword]);

  const handlePick = async (employeeId: string) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const ok = await assignIssue(issue.id, employeeId);
      if (ok) onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PopoverPrimitive.Root
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <PopoverPrimitive.Anchor
        virtualRef={virtualRef}
        aria-hidden
        className="pointer-events-none fixed h-0 w-0"
      />
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          side="bottom"
          sideOffset={6}
          collisionPadding={8}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (anchor.isConnected) anchor.focus({ preventScroll: true });
          }}
          className={cn(
            FLOATING_SURFACE_CLASS,
            "w-80 max-w-[calc(100vw-16px)] overflow-hidden p-1.5",
          )}
        >
          <Command shouldFilter={false} loop>
            <div className="p-1 pb-1.5">
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("issues.assign.searchPlaceholder")}
                aria-label={t("issues.assign.searchPlaceholder")}
                spellCheck={false}
                autoComplete="off"
                className={FORM_INPUT_CLASS}
              />
            </div>
            <Command.List
              aria-label={t("issues.assign.title")}
              className="max-h-72 overflow-y-auto"
            >
              {visibleOptions.length === 0 ? (
                <div className="px-2.5 py-2 ui-type-note text-text-muted">
                  {t("shell.combobox.noMatch")}
                </div>
              ) : (
                visibleOptions.map((option) => (
                  <Command.Item
                    key={option.value}
                    value={option.value}
                    disabled={submitting}
                    onSelect={() => void handlePick(option.value)}
                    className="ui-hover-surface flex w-full cursor-pointer select-none items-center gap-2 rounded-md px-2.5 py-2 text-left ui-type-note outline-none transition-colors text-text-secondary hover:bg-surface-hover hover:text-text data-[selected=true]:bg-surface-hover data-[selected=true]:text-text data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50"
                  >
                    {option.icon && (
                      <span className="flex shrink-0 items-center">
                        {option.icon}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate">
                      {option.label ?? option.value}
                      {option.description && (
                        <span className="ml-2 ui-type-code-sm text-text-muted">
                          {option.description}
                        </span>
                      )}
                    </span>
                  </Command.Item>
                ))
              )}
            </Command.List>
          </Command>
          {hasNoEmployees && (
            <p className="mt-1 border-t border-border px-2.5 pb-1 pt-2 ui-type-note text-text-muted">
              {t("issues.assign.empty")}
            </p>
          )}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
