/**
 * 资产编辑抽屉共用件
 *
 * MCP 服务定义 / 技能文件 / 知识库文档都采用「说明行 + 等宽文本域 + 保存」
 * 的编辑形态，这里统一交互与样式，避免三处各写一份。
 */

import type { ReactNode } from "react";
import { Save } from "lucide-react";
import { Button } from "../ui/Button";
import { TextArea } from "../ui/Field";
import { useT } from "../../i18n";

/** 编辑器文本域的默认最小高度 */
const EDITOR_MIN_HEIGHT_CLASS = "min-h-[300px]";
/** 抽屉内文档编辑器的最小高度 */
export const EDITOR_DRAWER_MIN_HEIGHT_CLASS = "min-h-[420px]";

/**
 * 编辑器顶部：左侧说明，右侧保存按钮。
 * 保存按钮由调用方通过 `disabled` 控制（未改动 / 不可编辑时禁用）。
 */
export function EditorBar({
  label,
  saving = false,
  disabled,
  onSave,
  error,
  saveLabel,
  marginClass = "mb-2",
}: {
  label: ReactNode;
  saving?: boolean;
  disabled: boolean;
  onSave: () => void;
  /** 校验错误：显示在保存按钮左侧 */
  error?: string | null;
  saveLabel?: string;
  /** 外层底边距；嵌在自带内边距的容器里时传 "mb-0" */
  marginClass?: string;
}) {
  const t = useT();
  return (
    <div
      className={`${marginClass} flex w-full shrink-0 items-center justify-between gap-2`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5 ui-type-label text-text-secondary">
        {label}
      </div>
      <div className="flex min-w-0 shrink-0 items-center gap-2">
               {error && (
          <span role="alert" className="truncate ui-type-note text-error">
            {error}
          </span>
        )}
        <Button
          size="sm"
          variant="primary"
          loading={saving}
          icon={<Save className="h-3.5 w-3.5" />}
          onClick={onSave}
          disabled={disabled}
        >
          {saveLabel ?? t("common.save")}
        </Button>
      </div>
    </div>
  );
}

/** 资产编辑器统一的等宽文本域 */
export function CodeTextarea({
  value,
  onChange,
  readOnly = false,
  autoFocus = false,
  placeholder,
  minHeightClass = EDITOR_MIN_HEIGHT_CLASS,
  rows,
  ariaLabel,
  ariaInvalid,
  typographyClass = "ui-type-code",
  className = "",
}: {
  value: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  minHeightClass?: string;
  rows?: number;
  /** 无可见标签时的可读名称 */
  ariaLabel?: string;
  ariaInvalid?: boolean;
  /** 排版角色：默认等宽 meta；阅读型编辑区可传入全局正文字号组合 */
  typographyClass?: string;
  className?: string;
}) {
  return (
    <TextArea
      value={value}
      onChange={onChange ? (event) => onChange(event.target.value) : undefined}
      readOnly={readOnly}
      autoFocus={autoFocus}
      spellCheck={false}
      placeholder={placeholder}
      rows={rows}
      aria-label={ariaLabel}
      aria-invalid={ariaInvalid ? true : undefined}
      className={`flex-1 resize-none rounded-lg p-inset ${typographyClass} ${minHeightClass} ${
        readOnly ? "opacity-80" : ""
      } ${className}`.trim()}
    />
  );
}
