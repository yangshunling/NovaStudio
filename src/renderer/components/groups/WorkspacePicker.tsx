/**
 * 团队工作区选择器 —— 通用 Select 的薄封装
 *
 * 在通用下拉之上只补充工作区语义：名称 + 短路径同行展示、菜单里每项带文件夹图标、
 * 顶部「工作区」分组标题与无工作区时的空态提示。
 * 定位、键盘、Esc、外部点击、焦点归还全部由 Select（Radix Select）负责。
 */

import { useEffect } from "react";
import { Folder } from "lucide-react";
import { shortPath, toMessage } from "../../lib/utils";
import { useChatStore } from "../../stores/chat";
import { toast } from "../../stores/toast";
import { useT } from "../../i18n";
import { Select, type SelectOption } from "../ui/Select";

interface WorkspacePickerProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  "aria-label"?: string;
  id?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}

function FolderBadge() {
  return (
    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-surface-2 text-text-muted">
      <Folder className="h-3.5 w-3.5" />
    </span>
  );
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
  const loadProjects = useChatStore((s) => s.loadProjects);

  // 弹窗打开（本组件挂载）时刷新工作区列表：
  // 首屏加载可能尚未完成或失败，避免下拉误报「还没有工作区」
  useEffect(() => {
    void loadProjects().catch((err) => toast.error(toMessage(err), 5000));
  }, [loadProjects]);

  // 团队必须绑定工作区：不提供「不使用工作区」选项
  const options: SelectOption[] = projects.map((project) => ({
    value: project.id,
    label: project.name,
    description: shortPath(project.cwd),
    title: `${project.name} · ${project.cwd}`,
    icon: <FolderBadge />,
  }));

  return (
    <Select
      id={id}
      value={value}
      onChange={onChange}
      options={options}
      disabled={disabled}
      placeholder={t("groups.create.workspacePlaceholder")}
      header={t("chat.workspace.header")}
      emptyText={t("groups.create.noWorkspaceProjects")}
      showDescriptionInTrigger
      minMenuWidth={300}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      className="ui-ring ui-surface-transition h-control-lg w-full rounded-lg bg-input-bg px-2.5 text-text hover:border-input-border-focus focus-visible:border-input-border-focus data-[state=open]:border-input-border-focus"
    />
  );
}
