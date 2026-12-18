import {
  CircleStop,
  RotateCw,
  SkipForward,
  UserCheck,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { TranslationKey } from "@shared/i18n";
import type {
  WorkflowFailureStrategy,
  WorkflowReviewMode,
} from "@shared/types";
import { inputClass } from "../../ui/Field";

const INPUT_CLASS = inputClass({ density: "compact" });

/**
 * 数字小输入框：视觉与 INPUT_CLASS 一致，但不撑满宽度。
 * 宽度在生成类名时就已排除 w-full，不依赖 Tailwind 的产出顺序。
 */
const COMPACT_INPUT_CLASS = `${inputClass({
  width: "auto",
  density: "compact",
})} text-center`;

const COL_W = 300;
const ROW_H = 160;

/** 失败策略的文案与解释；执行引擎按同一套语义实现 */
const FAILURE_OPTIONS: ReadonlyArray<{
  value: WorkflowFailureStrategy;
  labelKey: TranslationKey;
  hintKey: TranslationKey;
  icon: LucideIcon;
}> = [
  {
    value: "stop",
    labelKey: "workflows.editor.failure.stop.label",
    hintKey: "workflows.editor.failure.stop.hint",
    icon: CircleStop,
  },
  {
    value: "skip",
    labelKey: "workflows.editor.failure.skip.label",
    hintKey: "workflows.editor.failure.skip.hint",
    icon: SkipForward,
  },
  {
    value: "retry",
    labelKey: "workflows.editor.failure.retry.label",
    hintKey: "workflows.editor.failure.retry.hint",
    icon: RotateCw,
  },
];

/** 审核门禁的文案与解释 */
const REVIEW_OPTIONS: ReadonlyArray<{
  value: WorkflowReviewMode;
  labelKey: TranslationKey;
  hintKey: TranslationKey;
  icon: LucideIcon;
}> = [
  {
    value: "auto",
    labelKey: "workflows.editor.review.auto.label",
    hintKey: "workflows.editor.review.auto.hint",
    icon: Zap,
  },
  {
    value: "manual",
    labelKey: "workflows.editor.review.manual.label",
    hintKey: "workflows.editor.review.manual.hint",
    icon: UserCheck,
  },
];

const LABEL_CLASS = "mb-1.5 block ui-type-label text-text-secondary";
const SECTION_TITLE_CLASS = "mb-2 ui-type-body font-medium text-text";

export {
  INPUT_CLASS,
  COMPACT_INPUT_CLASS,
  COL_W,
  ROW_H,
  FAILURE_OPTIONS,
  REVIEW_OPTIONS,
  LABEL_CLASS,
  SECTION_TITLE_CLASS,
};
