/**
 * 工具授权条 — 展示在输入框上方，不阻塞其它交互。
 *
 * 只显示「当前会话」的待处理请求；其它会话的请求仍由会话列表的
 * 「等待授权」标记提示，切过去后再处理。
 *
 * 请求是带外的（不落库、不进消息流），回答后由主进程写回 CLI stdin。
 * 其中 AskUserQuestion（CLI 的用户询问）走同一条控制通道，但渲染成
 * 答题卡片：选项 / 多选 / 自定义输入，提交时把 answers 一并回传。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { MessageCircleQuestion, ShieldAlert } from "lucide-react";
import { Button } from "../ui/Button";
import { Input } from "../ui/Field";
import { Checkbox, Radio } from "../ui/Checkbox";
import { TextButton } from "../ui/TextButton";
import { useChatStore } from "../../stores/chat";
import { usePermissionPromptStore } from "../../stores/permissionPrompt";
import { requestComposerFocus } from "../../lib/chat-events";
import { useT, type TFunction } from "../../i18n";
import type {
  AskUserQuestionItem,
  PermissionPromptView,
} from "@shared/permission-prompt";

/** 入参预览上限：足够判断命令/路径，又不会把整份文件内容铺满输入区 */
const INPUT_PREVIEW_LIMIT = 3000;

function formatInput(input: unknown, t: TFunction): string {
  try {
    const text =
      typeof input === "string" ? input : JSON.stringify(input, null, 2);
    if (!text) return "";
    return text.length > INPUT_PREVIEW_LIMIT
      ? `${text.slice(0, INPUT_PREVIEW_LIMIT)}\n${t(
          "chat.permissionPrompt.inputTruncated",
        )}`
      : text;
  } catch {
    return String(input);
  }
}

/** 单题作答状态：optionLabel 或自定义文本（二选一） */
interface QuestionDraft {
  /** 选中的选项 label；多选时为数组 */
  selected: string[];
  /** 用户输入的「其他」文本；非空时优先于 selected提交 */
  custom: string;
}

function emptyDraft(): QuestionDraft {
  return { selected: [], custom: "" };
}

/** 把草稿组装成 CLI 需要的 answers 映射（question文本 → 答案字符串） */
function buildAnswers(
  questions: AskUserQuestionItem[],
  drafts: Record<number, QuestionDraft>,
): Record<string, string> {
  const answers: Record<string, string> = {};
  questions.forEach((question, index) => {
    const draft = drafts[index] ?? emptyDraft();
    const custom = draft.custom.trim();
    if (custom) {
      answers[question.question] = custom;
      return;
    }
    if (draft.selected.length > 0) {
      answers[question.question] = draft.selected.join(", ");
    }
  });
  return answers;
}

/** 单题作答是否已给出（选中任意选项或输入了自定义文本） */
function isDraftAnswered(draft: QuestionDraft | undefined): boolean {
  if (!draft) return false;
  return draft.selected.length > 0 || draft.custom.trim().length > 0;
}

/**
 * AskUserQuestion 问卷卡片（一次一题）。
 *
 * 与 Claude Code 终端观感一致：多道题不铺开，只展示当前一题并标明
 * 「第几题 / 共几题」；答完前面题目后折叠成一行摘要（可点击回改），
 * 非最后一题主按钮是「下一个」，最后一题才是「提交回答」。
 * 跳过走 allow + 空 answers（CLI 返回未作答）。
 */
function AskQuestionCard({
  view,
  pendingForSession,
  submitting,
  error,
  onSubmit,
  onSkip,
}: {
  view: PermissionPromptView;
  pendingForSession: number;
  submitting: boolean;
  error: string | null;
  onSubmit: (answers: Record<string, string>) => void;
  onSkip: () => void;
}) {
  const t = useT();
  const questions = view.questions ?? [];

  // 切换到下一条请求时清空作答状态并回到第一题
  const [drafts, setDrafts] = useState<Record<number, QuestionDraft>>({});
  const [step, setStep] = useState(0);
  useEffect(() => {
    setDrafts({});
    setStep(0);
  }, [view.requestId]);

  const total = questions.length;
  const currentIndex = Math.min(step, Math.max(0, total - 1));
  const question = questions[currentIndex];
  const draft = drafts[currentIndex] ?? emptyDraft();
  const isLast = currentIndex >= total - 1;
  const currentAnswered = isDraftAnswered(draft);

  const answers = useMemo(
    () => buildAnswers(questions, drafts),
    [questions, drafts],
  );
  const answeredCount = Object.keys(answers).length;
  // 前面任一题未答时，最后一题不能直接提交（避免跳步）
  const allPreviousAnswered = questions
    .slice(0, currentIndex)
    .every((_, index) => isDraftAnswered(drafts[index]));

  const toggleOption = (questionIndex: number, label: string, multiSelect: boolean) => {
    setDrafts((current) => {
      const draft = current[questionIndex] ?? emptyDraft();
      let selected: string[];
      if (multiSelect) {
        selected = draft.selected.includes(label)
          ? draft.selected.filter((item) => item !== label)
          : [...draft.selected, label];
      } else {
        selected = draft.selected.includes(label) ? [] : [label];
      }
      return {
        ...current,
        [questionIndex]: { ...draft, selected, custom: "" },
      };
    });
  };

  const setCustom = (questionIndex: number, value: string) => {
    setDrafts((current) => {
      const draft = current[questionIndex] ?? emptyDraft();
      return {
        ...current,
        // 输入自定义文本即视为放弃选项
        [questionIndex]: { ...draft, custom: value, selected: [] },
      };
    });
  };

  if (!question) return null;

  return (
    <div
      role="region"
      aria-label={t("chat.permissionPrompt.askTitle")}
      className="mb-2 rounded-md border border-accent/30 bg-accent/5 px-2.5 py-2"
    >
      <div className="flex items-center gap-2">
        <MessageCircleQuestion className="h-3.5 w-3.5 shrink-0 text-accent" />
        <span className="shrink-0 ui-type-sub font-medium text-accent">
          {t("chat.permissionPrompt.askTitle")}
        </span>
        {total > 1 && (
          <span className="shrink-0 rounded bg-surface-2 px-1.5 py-0.5 ui-type-code-sm tabular-nums text-text-muted">
            {t("chat.permissionPrompt.askProgress", {
              current: currentIndex + 1,
              total,
            })}
          </span>
        )}
        {pendingForSession > 1 && (
          <span className="shrink-0 ui-type-sub text-text-muted">
            {t("chat.permissionPrompt.morePending", {
              count: pendingForSession - 1,
            })}
          </span>
        )}
      </div>

      {/* 已作答的前序问题：折叠成一行摘要，可点击回到该题修改 */}
      {currentIndex > 0 && (
        <div className="mt-2 space-y-1 pl-5">
          {questions.slice(0, currentIndex).map((item, index) => {
            const itemAnswers = buildAnswers([item], { 0: drafts[index] });
            const summary = itemAnswers[item.question];
            return (
              <button
                key={`${item.question}-${index}`}
                type="button"
                onClick={() => setStep(index)}
                className="ui-clickable flex w-full items-baseline gap-2 rounded px-1.5 py-1 text-left ui-type-note transition-colors hover:bg-surface-hover"
                title={item.question}
              >
                <span className="shrink-0 text-text-muted">
                  {t("chat.permissionPrompt.askAnswered", { index: index + 1 })}
                </span>
                <span className="min-w-0 flex-1 truncate text-text-secondary">
                  {summary || t("chat.permissionPrompt.askUnanswered")}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-2 pl-5">
        <fieldset key={`${question.question}-${currentIndex}`} className="min-w-0">
          <legend className="mb-1.5 flex items-baseline gap-2 ui-type-note font-medium text-text">
            <span>{question.question}</span>
            {question.header && (
              <span className="shrink-0 rounded bg-surface-2 px-1.5 py-0.5 ui-type-code-sm text-text-muted">
                {question.header}
              </span>
            )}
            {question.multiSelect && (
              <span className="shrink-0 ui-type-note text-text-muted">
                {t("chat.permissionPrompt.askMultiSelect")}
              </span>
            )}
          </legend>
          <div className="space-y-1">
            {question.options.map((option) => {
              const checked = draft.selected.includes(option.label);
              return (
                <label
                  key={option.label}
                  className={`flex cursor-pointer items-start gap-2 rounded-md border px-2 py-1.5 transition-colors ${
                    checked
                      ? "border-accent/60 bg-accent/10"
                      : "border-border/70 bg-surface hover:bg-surface-hover"
                  }`}
                >
                  {question.multiSelect ? (
                    <Checkbox
                      className="mt-0.5"
                      checked={checked}
                      onChange={() =>
                        toggleOption(currentIndex, option.label, question.multiSelect)
                      }
                    />
                  ) : (
                    <Radio
                      className="mt-0.5"
                      name={`ask-${view.requestId}-${currentIndex}`}
                      checked={checked}
                      onChange={() =>
                        toggleOption(currentIndex, option.label, question.multiSelect)
                      }
                    />
                  )}
                  <span className="min-w-0">
                    <span className="block ui-type-sub font-medium text-text">
                      {option.label}
                    </span>
                    {option.description && (
                      <span className="block ui-type-note text-text-muted">
                        {option.description}
                      </span>
                    )}
                  </span>
                </label>
              );
            })}
            <Input
              value={draft.custom}
              onChange={(event) => setCustom(currentIndex, event.target.value)}
              onKeyDown={(event) => {
                // 中文输入法选词的回车不能当提交；非最后一题回车进入下一题
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (isLast) {
                  if (
                    !submitting &&
                    currentAnswered &&
                    allPreviousAnswered &&
                    answeredCount > 0
                  ) {
                    onSubmit(answers);
                  }
                } else if (currentAnswered) {
                  setStep((value) => value + 1);
                }
              }}
              placeholder={`${t("chat.permissionPrompt.askCustom")} — ${t(
                "chat.permissionPrompt.askCustomPlaceholder",
              )}`}
              aria-label={t("chat.permissionPrompt.askCustom")}
              className="w-full"
            />
          </div>
        </fieldset>
      </div>

      {error && (
        <p role="alert" className="mt-1.5 pl-5 ui-type-sub text-error">
          {t("chat.permissionPrompt.deliveryError", { error })}
        </p>
      )}

      <div className="mt-2.5 flex items-center justify-end gap-1.5 pl-5">
        <Button
          variant="dangerSoft"
          size="xs"
          onClick={onSkip}
          disabled={submitting}
          title={t("chat.permissionPrompt.askSkipTitle")}
        >
          {t("chat.permissionPrompt.askSkip")}
        </Button>
        {!isLast ? (
          <Button
            variant="primary"
            size="xs"
            onClick={() => setStep((value) => value + 1)}
            disabled={submitting || !currentAnswered}
            title={t("chat.permissionPrompt.askNext")}
          >
            {t("chat.permissionPrompt.askNext")}
          </Button>
        ) : (
          <Button
            variant="primary"
            size="xs"
            loading={submitting}
            onClick={() => onSubmit(answers)}
            disabled={
              submitting || !currentAnswered || !allPreviousAnswered || answeredCount === 0
            }
            title={t("chat.permissionPrompt.askSubmit")}
          >
            {error
              ? t("chat.permissionPrompt.retryAllow")
              : t("chat.permissionPrompt.askSubmit")}
          </Button>
        )}
      </div>
    </div>
  );
}

export function PermissionPromptBanner() {
  const t = useT();
  const sessionId = useChatStore((s) => s.currentSessionId);

  // 当前会话最早的一条待处理请求
  const requestId = usePermissionPromptStore((s) => {
    if (!sessionId) return null;
    return s.order.find((id) => s.byId[id]?.sessionId === sessionId) ?? null;
  });
  const view = usePermissionPromptStore((s) =>
    requestId ? s.byId[requestId] : null,
  );
  const pendingForSession = usePermissionPromptStore(
    (s) => (sessionId ? (s.countBySession[sessionId] ?? 0) : 0),
  );
  const submitting = usePermissionPromptStore((s) => s.submitting);
  const answer = usePermissionPromptStore((s) => s.answer);
  const error = usePermissionPromptStore((s) =>
    requestId ? s.errors[requestId] ?? null : null,
  );

  const [showInput, setShowInput] = useState(false);
  // 切换到下一条请求时收起入参
  useEffect(() => {
    setShowInput(false);
  }, [requestId]);
  /** 授权条根节点：用于判断会话区当前是否可见（切到别的页面时它是隐藏的） */
  const bannerRef = useRef<HTMLDivElement>(null);

  const isQuestion = !!view?.questions && view.questions.length > 0;

  /** 回答后把焦点交还输入框：授权条会随即消失，焦点不应掉到 body */
  const answerAndRefocus = (
    behavior: "allow" | "deny",
    answers?: Record<string, string>,
  ) => {
    if (!view) return;
    const requestId = view.requestId;
    void answer(requestId, behavior, answers).finally(() => {
      // 仅当请求确实已被处理（授权条消失）才把焦点交还输入框；失败时留在原地重试
      if (!usePermissionPromptStore.getState().byId[requestId]) {
        requestComposerFocus();
      }
    });
  };

  /*
   * 键盘快捷回答：Ctrl/Cmd+Enter 允许、Ctrl/Cmd+Backspace 拒绝。
   * 问卷卡片不用这组快捷键（答案需要选择题 / 输入），仅在普通授权时生效。
   * 有弹窗打开时不抢按键，避免和弹窗自身的 Enter 语义冲突。
   */
  useEffect(() => {
    if (!view || !requestId || isQuestion) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.altKey || event.shiftKey) return;
      if (event.key !== "Enter" && event.key !== "Backspace") return;
      if (document.querySelector('[role="dialog"]')) return;
      // 会话区被隐藏（切到别的页面）时不抢按键
      if (!bannerRef.current || bannerRef.current.offsetParent === null) return;
      const target = event.target as HTMLElement | null;
      // 输入控件里的按键属于编辑操作：Ctrl+Backspace 是删词，不能当拒绝；
      // Ctrl+Enter 只保留给会话输入框（快捷键说明里的一处入口）
      if (
        target &&
        (target.tagName === "TEXTAREA" ||
          target.tagName === "INPUT" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        if (event.key === "Backspace") return;
        const isComposer =
          target instanceof HTMLTextAreaElement &&
          target.classList.contains("ui-composer-input");
        if (!isComposer) return;
      }
      event.preventDefault();
      if (submitting) return;
      answerAndRefocus(event.key === "Enter" ? "allow" : "deny");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, requestId, isQuestion, submitting, answer]);

  if (!view) return null;

  if (isQuestion) {
    return (
      <AskQuestionCard
        view={view}
        pendingForSession={pendingForSession}
        submitting={submitting}
        error={error}
        onSubmit={(answers) => answerAndRefocus("allow", answers)}
        onSkip={() => answerAndRefocus("allow", {})}
      />
    );
  }

  const inputText = formatInput(view.input, t);

  return (
    <div
      ref={bannerRef}
      role="region"
      aria-label={t("chat.permissionPrompt.title")}
      className="mb-2 rounded-md border border-error/30 bg-error-bg/25 px-2.5 py-2"
    >
      <div className="flex items-center gap-2">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-error" />
        <span className="shrink-0 ui-type-sub font-medium text-error">
          {t("chat.permissionPrompt.title")}
        </span>
        <span className="shrink-0 ui-type-note font-medium text-text">
          {view.displayName}
        </span>
        {view.description && (
          <code
            title={view.description}
            className="min-w-0 flex-1 truncate ui-type-code-sm text-text-muted"
          >
            {view.description}
          </code>
        )}
        {pendingForSession > 1 && (
          <span className="shrink-0 ui-type-sub text-text-muted">
            {t("chat.permissionPrompt.morePending", {
              count: pendingForSession - 1,
            })}
          </span>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {inputText && (
            <TextButton
              onClick={() => setShowInput((value) => !value)}
              aria-expanded={showInput}
            >
              {showInput
                ? t("chat.permissionPrompt.hideInput")
                : t("chat.permissionPrompt.showInput")}
            </TextButton>
          )}
          <Button
            variant="dangerSoft"
            size="xs"
            onClick={() => answerAndRefocus("deny")}
            loading={submitting}
            title={t("chat.permissionPrompt.denyTitle")}
          >
            {t("chat.permissionPrompt.deny")}
          </Button>
          <Button
            variant="primary"
            size="xs"
            onClick={() => answerAndRefocus("allow")}
            disabled={submitting}
            title={t("chat.permissionPrompt.allowTitle")}
          >
            {error
              ? t("chat.permissionPrompt.retryAllow")
              : t("chat.permissionPrompt.allow")}
          </Button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-1.5 pl-5 ui-type-sub text-error">
          {t("chat.permissionPrompt.deliveryError", { error })}
        </p>
      )}

      {(view.decisionReason || showInput) && (
        <div className="mt-1.5 pl-5">
          {view.decisionReason && (
            <p className="ui-type-sub text-text-muted">
              {view.decisionReason}
            </p>
          )}
          {showInput && inputText && (
            <pre className="mt-1.5 max-h-40 overflow-auto rounded-md border border-border/70 bg-input-bg p-2 ui-type-code-sm text-text-secondary">
              {inputText}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
