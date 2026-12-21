/**
 * Git 面板的分支相关 UI：当前分支选择器、切换确认对话框与新建分支对话框。
 */

import type { GitBranchInfo, GitStatusDetail } from "@shared/git";
import { AlertTriangle, GitBranch } from "lucide-react";
import { useT } from "../../../i18n";
import { Button } from "../../ui/Button";
import { Select } from "../../ui/Select";
import { Dialog, DialogActions } from "../../ui/Dialog";
import { Field, TextInput } from "../../ui/Field";

interface BranchSelectorProps {
  status: GitStatusDetail;
  branches: GitBranchInfo[];
  operationBusy: boolean;
  onRequestCheckout: (branch: string) => void;
}

export function BranchSelector({
  status,
  branches,
  operationBusy,
  onRequestCheckout,
}: BranchSelectorProps) {
  const t = useT();
  const branchOptions = branches.map((branch) => ({
    value: branch.name,
    label: branch.current
      ? t("workspaces.git.currentBranch", { branch: branch.name })
      : branch.name,
  }));

  return (
    <>
      <div className="ws-branch">
        <GitBranch className="h-3.5 w-3.5 shrink-0 text-accent" />
        {branchOptions.length > 0 ? (
          <Select
            value={status.branch ?? ""}
            onChange={onRequestCheckout}
            options={branchOptions}
            disabled={operationBusy || Boolean(status.inProgress)}
            className="ws-branch-name h-control-sm max-w-44 text-text-secondary"
            minMenuWidth={200}
            aria-label={t("workspaces.git.switchBranch")}
          />
        ) : (
          <span className="ws-branch-name text-text-muted">
            {t("workspaces.git.noBranches")}
          </span>
        )}
        {(status.ahead > 0 || status.behind > 0) && (
          <span className="ws-branch-meta">
            {status.ahead > 0 && <span>↑{status.ahead}</span>}
            {status.behind > 0 && <span>↓{status.behind}</span>}
          </span>
        )}
      </div>

      {status.detached && (
        <span className="ws-warning">
          <AlertTriangle className="h-3 w-3" />
          detached HEAD
        </span>
      )}
    </>
  );
}

interface SwitchBranchDialogProps {
  branchToCheckout: string | null;
  changes: number;
  operationBusy: boolean;
  checkoutBusy: boolean;
  onClose: () => void;
  onCommitThenSwitch: () => void;
  onSwitchNow: (branch: string) => void;
}

export function SwitchBranchDialog({
  branchToCheckout,
  changes,
  operationBusy,
  checkoutBusy,
  onClose,
  onCommitThenSwitch,
  onSwitchNow,
}: SwitchBranchDialogProps) {
  const t = useT();

  return (
    <Dialog
      open={Boolean(branchToCheckout)}
      onClose={onClose}
      title={t("workspaces.git.switchBranch")}
      width="sm"
    >
      <p className="ui-type-note text-text-secondary">
        {t("workspaces.git.switchDialogMessage", { count: changes })}
      </p>
      <DialogActions>
        <Button onClick={onClose} disabled={operationBusy}>
          {t("common.cancel")}
        </Button>
        <Button onClick={onCommitThenSwitch} disabled={operationBusy}>
          {t("workspaces.git.commitThenSwitch")}
        </Button>
        <Button
          variant="primary"
          loading={checkoutBusy}
          onClick={() => {
            const branch = branchToCheckout;
            onClose();
            if (branch) onSwitchNow(branch);
          }}
        >
          {t("workspaces.git.stillSwitch")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

interface NewBranchDialogProps {
  open: boolean;
  name: string;
  onNameChange: (name: string) => void;
  operationBusy: boolean;
  createBusy: boolean;
  onClose: () => void;
  onCancel: () => void;
  onCreate: () => void;
}

export function NewBranchDialog({
  open,
  name,
  onNameChange,
  operationBusy,
  createBusy,
  onClose,
  onCancel,
  onCreate,
}: NewBranchDialogProps) {
  const t = useT();

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("workspaces.git.newBranch")}
      width="sm"
      description={t("workspaces.git.newBranchDesc")}
    >
      <Field label={t("workspaces.git.branchNameLabel")} required>
        <TextInput
          value={name}
          onChange={(event) => onNameChange(event.target.value)}
          placeholder="feature/my-change"
          autoFocus
          onKeyDown={(event) => {
            // 中文输入法选词的回车不能当提交
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter") {
              event.preventDefault();
              if (!createBusy && !operationBusy) onCreate();
            }
          }}
        />
      </Field>
      <DialogActions>
        <Button onClick={onCancel} disabled={operationBusy}>
          {t("common.cancel")}
        </Button>
        <Button
          variant="primary"
          loading={createBusy}
          disabled={!name.trim() || operationBusy}
          onClick={onCreate}
        >
          {t("workspaces.git.createAndSwitch")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
