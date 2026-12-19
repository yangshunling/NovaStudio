/**
 * 工作区菜单 —— 输入框「指定工作区」下拉
 *
 * 候选集合与排序的纯数据层（展示与交互由 ProjectSelector 的 Popover + cmdk 负责）：
 *
 *   解绑（仅已绑定时）→ 各工作区 → 管理工作区…
 *
 * 选择行为不在这里做：交给 lib/workspace-switch 的 switchWorkspace，
 * 确认文案与运行中拦截也由那里统一。
 */

import { useEffect, useState } from "react";
import { Folder, FolderCog, FolderMinus } from "lucide-react";
import type { Project } from "@shared/types";
import { ipc } from "../../lib/ipc";
import { shortPath } from "../../lib/utils";
import { translate, type Locale } from "@shared/i18n";

export interface WorkspaceMenuItem {
  key: string;
  kind: "default" | "project" | "manage";
  /** 工作区 id；默认项 / 管理项为 null */
  id: string | null;
  name: string;
  /** 行内副标题（已压缩的短路径 / 说明） */
  detail: string;
  /** 完整路径，作为 tooltip */
  title?: string;
  current: boolean;
}

/** 未绑定工作区时实际使用的路径（主进程解析 defaultCwd / 主目录） */
export function useWorkspaceDefaultCwd(): string | null {
  const [defaultCwd, setDefaultCwd] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    ipc
      .getDefaultCwd()
      .then((cwd) => {
        if (alive) setDefaultCwd(cwd);
      })
      .catch(() => {
        // 取不到时退回「默认目录」文案，不影响选择
      });
    return () => {
      alive = false;
    };
  }, []);
  return defaultCwd;
}

export function buildWorkspaceItems({
  projects,
  currentProjectId,
  defaultCwd,
  locale = "zh-CN",
}: {
  projects: Project[];
  currentProjectId: string | null;
  defaultCwd: string | null;
  locale?: Locale;
}): WorkspaceMenuItem[] {
  const items: WorkspaceMenuItem[] = [];

  // 已绑定时才提供解绑入口，避免无意义的一行
  if (currentProjectId) {
    items.push({
      key: "workspace:none",
      kind: "default",
      id: null,
      name: translate(locale, "chat.workspace.defaultName"),
      detail: defaultCwd
        ? shortPath(defaultCwd)
        : translate(locale, "chat.workspace.defaultDetail"),
      title: defaultCwd ?? undefined,
      current: false,
    });
  }

  for (const project of projects) {
    items.push({
      key: `workspace:${project.id}`,
      kind: "project",
      id: project.id,
      name: project.name,
      detail: shortPath(project.cwd),
      title: project.cwd,
      current: project.id === currentProjectId,
    });
  }

  items.push({
    key: "workspace:manage",
    kind: "manage",
    id: null,
    name: translate(locale, "chat.workspace.manage"),
    detail: translate(locale, "chat.workspace.manageDetail"),
    current: false,
  });

  return items;
}

/** 行图标：解绑 / 工作区 / 管理 */
export function ItemIcon({
  kind,
  current,
}: {
  kind: WorkspaceMenuItem["kind"];
  current: boolean;
}) {
  if (kind === "manage") {
    return <FolderCog className="h-4 w-4 shrink-0 text-text-muted" />;
  }
  if (kind === "default") {
    return <FolderMinus className="h-4 w-4 shrink-0 text-text-muted" />;
  }
  return (
    <Folder
      className={`h-4 w-4 shrink-0 ${
        current ? "text-accent" : "text-text-muted"
      }`}
    />
  );
}

