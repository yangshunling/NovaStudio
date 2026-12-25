/**
 * Issue 评论输入条
 *
 * 固定在详情抽屉底部，不随中央时间线滚动：执行结束后用户可以补充修改意见，
 * 发送后 Issue 自动回到执行中，由执行器基于原会话上下文继续修改。
 */

import { useState } from "react";
import { Send } from "lucide-react";
import { canCommentIssue } from "@shared/issue-policy";
import type { Issue } from "@shared/types";
import { useIssueStore } from "../../stores/issues";
import { Button } from "../ui/Button";
import { TextArea } from "../ui/Field";
import { useT } from "../../i18n";

export function IssueComments({
  issue,
  onClose,
}: {
  issue: Issue;
  /** 评论成功触发继续执行后关闭详情抽屉 */
  onClose?: () => void;
}) {
  const t = useT();
  const addComment = useIssueStore((s) => s.commentIssue);
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!canCommentIssue(issue)) return null;

  const submit = async () => {
    const text = draft.trim();
    if (!text || submitting) return;
    setSubmitting(true);
    try {
      const comment = await addComment(issue.id, text);
      if (comment) {
        setDraft("");
        onClose?.();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="shrink-0 border-t border-border bg-surface-2/25 px-4 py-2">
      <div className="flex items-end gap-1.5">
        <TextArea
          rows={1}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void submit();
            }
          }}
          placeholder={t("issues.comments.placeholder")}
          aria-label={t("issues.comments.title")}
          className="max-h-24 min-h-control-lg flex-1 resize-none py-2"
          disabled={submitting}
        />
        <Button
          size="xs"
          variant="primary"
          className="h-control-lg shrink-0"
          icon={<Send className="h-3 w-3" />}
          loading={submitting}
          disabled={!draft.trim() || submitting}
          onClick={() => void submit()}
        >
          {t("issues.comments.submit")}
        </Button>
      </div>
    </div>
  );
}
