/**
 * 团队工作区选择器
 *
 * 比通用 Select 更贴合表单场景：触发器做成一张紧凑的卡片
 * （图标 + 工作区名 + 短路径），下拉菜单里每项同样展示名称与路径，
 * 并保留键盘操作与外部点击关闭。
 */

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Folder } from "lucide-react";
import { estimateMenuHeight, placePopup } from "../../lib/popup";
import { shortPath } from "../../lib/utils";
import { useDismissableLayer } from "../../hooks/useDismissableLayer";
import { useChatStore } from "../../stores/chat";
import { useT } from "../../i18n";

interface WorkspacePickerProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  "aria-label"?: string;
  id?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}

interface PickerOption {
  value: string;
  name: string;
  detail: string;
  title?: string;
}

export function WorkspacePicker({
  value,
  onChange,
  disabled = false,
  "aria-label": ariaLabel,
  id,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
}: WorkspacePickerProps) {
  const t = useT();
  const projects = useChatStore((s) => s.projects);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{
    left: number;
    top: number;
    width: number;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // 团队必须绑定工作区：不再提供「不使用工作区」选项
  const options: PickerOption[] = projects.map((project) => ({
    value: project.id,
    name: project.name,
    detail: shortPath(project.cwd),
    title: project.cwd,
  }));
  const selected = options.find((option) => option.value === value);

  const openMenu = () => {
    if (disabled) return;
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    setPosition(
      placePopup(rect, {
        minWidth: 300,
        estimatedHeight: estimateMenuHeight(Math.max(options.length, 1)) + 48,
      }),
    );
    setOpen(true);
  };

  useDismissableLayer(open, () => setOpen(false), [menuRef, triggerRef], triggerRef);

  useEffect(() => {
    if (!open || !menuRef.current) return;
    const active =
      menuRef.current.querySelector<HTMLButtonElement>('[aria-selected="true"]') ??
      menuRef.current.querySelector<HTMLButtonElement>(
        '[role="option"]:not(:disabled)',
      );
    active?.focus();
  }, [open]);

  const handleMenuKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Tab") {
      event.preventDefault();
      setOpen(false);
      requestAnimationFrame(() => triggerRef.current?.focus());
      return;
    }
    if (
      event.key !== "ArrowDown" &&
      event.key !== "ArrowUp" &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return;
    }
    event.preventDefault();
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="option"]:not(:disabled)',
      ) ?? [],
    );
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? items.length - 1
          : event.key === "ArrowDown"
            ? (current + 1) % items.length
            : (current - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  const pick = (option: PickerOption) => {
    onChange(option.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={(event) => {
          if (
            event.key === "Enter" ||
            event.key === " " ||
            event.key === "ArrowDown"
          ) {
            event.preventDefault();
            if (!open) openMenu();
          }
        }}
        className={`ui-ring ui-surface-transition group ui-control flex w-full items-center gap-2 rounded-lg bg-input-bg px-2.5 text-left outline-none transition-colors hover:border-input-border-focus focus-visible:border-input-border-focus disabled:cursor-not-allowed disabled:opacity-50 ${
          open ? "border-input-border-focus" : ""
        }`}
      >
        <span
          className={`grid h-6 w-6 shrink-0 place-items-center rounded-md ${
            selected
              ? "bg-accent/10 text-accent"
              : "bg-surface-2 text-text-muted"
          }`}
        >
          <Folder className="h-3.5 w-3.5" />
        </span>
        {/* 工作区名称与路径同一行展示，触发器高度与普通输入框一致 */}
        <span className="flex min-w-0 flex-1 items-baseline gap-2">
          <span
            className={`max-w-[45%] shrink-0 truncate ui-type-item font-medium ${
              selected ? "text-text" : "text-text-muted"
            }`}
          >
            {selected?.name ?? t("groups.create.workspacePlaceholder")}
          </span>
          <span
            title={selected?.title}
            className="min-w-0 flex-1 truncate ui-type-code-sm text-text-muted"
          >
            {selected
              ? selected.detail
              : projects.length === 0
                ? t("groups.create.noWorkspaceProjects")
                : t("groups.create.workspacePlaceholderDetail")}
          </span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-text-muted transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open &&
        position &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            tabIndex={-1}
            onKeyDown={handleMenuKeyDown}
            style={{
              left: position.left,
              top: position.top,
              width: position.width,
              maxHeight: 340,
            }}
            className="ui-dropdown-in ui-glass-strong ui-ring ui-depth fixed z-[60] overflow-y-auto rounded-xl p-1.5"
          >
            <div className="px-2.5 pb-1 pt-1.5 ui-type-sub text-text-muted">
              {t("chat.workspace.header")}
            </div>
            {options.length === 0 ? (
              <p className="px-2.5 py-2 ui-type-note text-text-muted">
                {t("groups.create.noWorkspaceProjects")}
              </p>
            ) : (
              options.map((option) => {
                const active = option.value === value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => pick(option)}
                    title={`${option.name} · ${option.title ?? option.detail}`}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                      active
                        ? "bg-accent-soft text-text"
                        : "text-text-secondary hover:bg-surface-hover hover:text-text"
                    }`}
                  >
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-md ${
                        active
                          ? "bg-accent/15 text-accent"
                          : "bg-surface-2 text-text-muted"
                      }`}
                    >
                      <Folder className="h-3.5 w-3.5" />
                    </span>
                    <span className="flex min-w-0 flex-1 items-baseline gap-2">
                      <span
                        className={`max-w-[45%] shrink-0 truncate ui-type-body ${
                          active ? "font-medium text-text" : ""
                        }`}
                      >
                        {option.name}
                      </span>
                      <span
                        title={option.title}
                        className="min-w-0 flex-1 truncate ui-type-code-sm text-text-muted"
                      >
                        {option.detail}
                      </span>
                    </span>
                    {active && <Check className="h-4 w-4 shrink-0 text-accent" />}
                  </button>
                );
              })
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
