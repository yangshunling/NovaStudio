/**
 * 全局命令面板（Ctrl/Cmd + K）
 *
 * 提供跨页面的快速跳转与高频动作入口，减少在侧栏 14 个入口里逐个找：
 * - 输入过滤页面 / 动作；
 * - ↑↓ 选择，Enter 执行，Esc 关闭；
 * - 点击也执行。
 *
 * 只依赖 chat store 的 setViewMode / newSession，不引入额外状态库。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlarmClock,
  Bot,
  ChartNoAxesCombined,
  FolderKanban,
  Library,
  ListTodo,
  MessageSquare,
  MessageSquarePlus,
  MessageSquareText,
  Plug,
  Settings,
  Sparkles,
  Users,
  Waypoints,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { useChatStore } from "../../stores/chat";
import { requestComposerFocus } from "../../lib/chat-events";
import { Modal } from "../ui/Modal";

interface CommandItem {
  id: string;
  label: string;
  hint: string;
  Icon: LucideIcon;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const setViewMode = useChatStore((s) => s.setViewMode);
  const setShowSettings = useChatStore((s) => s.setShowSettings);

  const items = useMemo<CommandItem[]>(() => {
    const go = (mode: Parameters<typeof setViewMode>[0]) => () => {
      void setViewMode(mode);
      onClose();
    };
    const nav: Array<[string, string, LucideIcon, Parameters<typeof setViewMode>[0]]> = [
      ["会话管理", "对话与历史会话", MessageSquare, "chat"],
      ["待办事项", "任务清单与周报", ListTodo, "todos"],
      ["工作区", "文件、Git 与终端", FolderKanban, "workspaces"],
      ["工作流", "编排画布与运行记录", Waypoints, "workflow"],
      ["触发器", "定时与事件绑定", AlarmClock, "triggers"],
      ["自动化任务", "看板与执行记录", Workflow, "automation"],
      ["数字员工", "人设、技能与能力绑定", Users, "employees"],
      ["MCP", "服务定义与导入", Plug, "mcp"],
      ["SKILL", "技能文件管理", Sparkles, "skills"],
      ["提示词", "常用提示词库", MessageSquareText, "prompts"],
      ["知识库", "文档与全文检索", Library, "knowledge"],
      ["Agent 配置", "模型与运行配置", Bot, "agents"],
      ["用量统计", "Token 与费用分析", ChartNoAxesCombined, "usage"],
    ];
    return [
      {
        id: "action:new-session",
        label: "新建会话",
        hint: "回到对话页并聚焦输入框",
        Icon: MessageSquarePlus,
        run: () => {
          const state = useChatStore.getState();
          state.newSession();
          void setViewMode("chat");
          requestComposerFocus();
          onClose();
        },
      },
      {
        id: "action:settings",
        label: "打开设置",
        hint: "通用 / 外观 / 自动化 / 关于与更新",
        Icon: Settings,
        run: () => {
          onClose();
          setShowSettings(true);
        },
      },
      ...nav.map(([label, hint, Icon, mode]) => ({
        id: `nav:${mode}`,
        label,
        hint,
        Icon,
        run: go(mode),
      })),
    ];
  }, [onClose, setShowSettings, setViewMode]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(keyword) ||
        item.hint.toLowerCase().includes(keyword),
    );
  }, [items, query]);

  // 打开时重置搜索并聚焦输入框
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIdx(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  // 高亮项始终滚动到可见区域
  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-command-index="${activeIdx}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIdx, open]);

  const execute = (index: number) => {
    const item = filtered[index];
    if (!item) return;
    item.run();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      widthClass="w-[520px] max-w-[92vw]"
      ariaLabel="命令面板"
    >
      <div className="flex flex-col overflow-hidden">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActiveIdx((idx) =>
                  Math.min(idx + 1, Math.max(0, filtered.length - 1)),
                );
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActiveIdx((idx) => Math.max(0, idx - 1));
              } else if (event.key === "Enter") {
                event.preventDefault();
                execute(activeIdx);
              }
            }}
            aria-label="搜索命令或页面"
            placeholder="搜索页面或动作…"
            className="min-w-0 flex-1 bg-transparent ui-type-body text-text outline-none placeholder-text-muted"
          />
          <kbd className="shrink-0 rounded border border-border bg-surface-2 px-1.5 py-0.5 ui-type-code-sm text-text-muted">
            Esc
          </kbd>
        </div>

        <div
          ref={listRef}
          role="listbox"
          aria-label="命令列表"
          className="max-h-[320px] overflow-y-auto p-1.5"
        >
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center ui-type-note text-text-muted">
              没有匹配的页面或动作
            </p>
          ) : (
            filtered.map((item, index) => {
              const active = index === activeIdx;
              return (
                <button
                  key={item.id}
                  data-command-index={index}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setActiveIdx(index)}
                  onClick={() => execute(index)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                    active
                      ? "bg-selected text-text"
                      : "text-text-secondary hover:bg-surface-hover hover:text-text"
                  }`}
                >
                  <item.Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? "text-accent" : "text-text-muted"
                    }`}
                  />
                  <span className="min-w-0 flex-1 truncate ui-type-item">
                    {item.label}
                  </span>
                  <span className="min-w-0 shrink-0 truncate ui-type-sub text-text-muted">
                    {item.hint}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
}
