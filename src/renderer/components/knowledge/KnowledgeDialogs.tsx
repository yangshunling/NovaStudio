/**
 * 知识库预览、表单弹窗与空态组件
 *
 * 从 KnowledgeView页面拆出，页面只保留列表、选择、上传与文件操作编排。
 */

import { useEffect, useRef, useState } from "react";
import {
  ExternalLink,
  Eye,
  FileText,
  FolderUp,
  Library,
  Pencil,
  Plus,
  Upload,
} from "lucide-react";
import { ipc } from "../../lib/ipc";
import { formatBytes, isSameText, normalizeNewlines, toMessage } from "../../lib/utils";
import { useDiscardGuard } from "../../hooks/useDiscardGuard";
import { useUnsavedGuard } from "../../lib/unsaved-guard";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import { CodeTextarea, EditorBar } from "../asset/EditorUi";
import { Field, TextArea, TextInput } from "../ui/Field";
import { Button } from "../ui/Button";
import { CloseButton } from "../ui/CloseButton";
import { Dialog, DialogActions } from "../ui/Dialog";
import { FileTypeIcon } from "../ui/FileTypeIcon";
import { EmptyBlock, EmptyState, ErrorState, LoadingState } from "../ui/EmptyState";
import { CodeView } from "../ui/CodeView";
import { MarkdownRenderer } from "../ui/MarkdownRenderer";
import { isMarkdownFile, isTextFile } from "@shared/file-kinds";
import { languageForFile } from "@shared/code-language";
import { errorMessage } from "@shared/error";
import { useT } from "../../i18n";
import type { KnowledgeBaseAsset } from "@shared/types";

type UploadKind = "files" | "folders";

function KnowledgePreview({
  kbId,
  relativePath,
  onClose,
  onDirtyGuardChange,
  onSaved,
  className = "",
}: {
  kbId: string;
  relativePath: string;
  /** 关闭预览：调用方负责丢弃确认 */
  onClose: () => void;
  /** 把「能否丢弃草稿」交给父组件：切换文档 / 目录时父组件直接换 props */
  onDirtyGuardChange?: (guard: (() => Promise<boolean>) | null) => void;
  onSaved?: () => void;
  className?: string;
}) {
  const t = useT();
  const [meta, setMeta] = useState<{ size: number; truncated: boolean } | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [savedContent, setSavedContent] = useState("");
  const [saving, setSaving] = useState(false);
  /** 默认预览模式；点「编辑」才进入文本域编辑 */
  const [editing, setEditing] = useState(false);

  const name = relativePath.split("/").pop() ?? relativePath;
  // 二进制文件没有可读正文：不请求内容，只提示用系统程序打开
  const textual = isTextFile(name);
  const markdown = isMarkdownFile(name);

  // 切换文档后一律回到预览模式
  useEffect(() => {
    setEditing(false);
  }, [kbId, relativePath]);

  useEffect(() => {
    if (!textual) {
      setLoading(false);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    ipc
      .readKnowledgeDocument(kbId, relativePath)
      .then((document) => {
        if (cancelled) return;
        if (!document) {
          setError(t("assets.kb.docNotExist"));
          return;
        }
        // 先统一行尾：<textarea> 会把 CRLF 归一化成 LF，
        // 否则用户改回原样后仍会被当成「有改动」
        const normalized = normalizeNewlines(document.content);
        setDraft(normalized);
        setSavedContent(normalized);
        setMeta({ size: document.size, truncated: document.truncated });
      })
      .catch((err) => {
        if (!cancelled) {
          setError(errorMessage(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kbId, relativePath, textual]);

  const dirty = !isSameText(draft, savedContent);

  // 切侧栏 / 关窗时走统一守卫
  useUnsavedGuard({
    id: `knowledge-doc:${kbId}:${relativePath}`,
    label: t("assets.kb.unsavedDoc", { name }),
    dirty,
  });

  const handleSave = async () => {
    if (saving || !dirty || meta?.truncated) return;
    setSaving(true);
    try {
      const result = await ipc.writeKnowledgeDocument(
        kbId,
        relativePath,
        draft,
      );
      if (!result.ok) {
        toast.error(result.error, 5000);
        return;
      }
      setSavedContent(draft);
      setMeta({ size: result.document.size, truncated: false });
      toast.success(t("assets.kb.docSaved", { name }));
      onSaved?.();
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setSaving(false);
    }
  };

  /** 有未保存修改时，丢弃前必须确认 */
  const confirmDiscard = async (): Promise<boolean> => {
    if (!dirty) return true;
    return confirmDialog({
      title: t("common.discardTitle"),
      message: t("assets.kb.docDiscardMsg"),
      confirmLabel: t("common.discardConfirm"),
      tone: "danger",
    });
  };

  /** 遮罩 / Esc / 关闭按钮 */
  const requestClose = async () => {
    if (await confirmDiscard()) onClose();
  };

  /* 父组件切换文档时直接换 props；把检查函数交出去，切换前先问一次 */
  useEffect(() => {
    onDirtyGuardChange?.(confirmDiscard);
    return () => onDirtyGuardChange?.(null);
  });

  const openWithSystem = async () => {
    const ok = await ipc.openKnowledgeDocument(kbId, relativePath);
    if (!ok) toast.error(t("assets.kb.openWithSystemFailed"));
  };

  return (
    <section
      aria-label={name}
      className={`flex min-h-0 min-w-0 flex-col ${className}`.trim()}
    >
      {/* 预览面板：铺满侧栏，无外圈留白与圆角；头部带一层强调色氛围光 */}
      <div className="ui-card-material relative flex min-h-0 flex-1 flex-col overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-14 -top-20 h-48 w-48 rounded-full bg-accent-soft opacity-80 blur-3xl"
        />

        <header className="relative flex shrink-0 items-start gap-3 border-b border-border/70 px-card py-3.5">
          <FileTypeIcon name={name} size={24} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate ui-type-title text-text">{name}</h2>
              {dirty && (
                <span className="shrink-0 rounded-full bg-accent-soft px-1.5 py-0.5 ui-type-sub font-medium text-accent">
                  {t("workspaces.filePreview.unsaved")}
                </span>
              )}
            </div>
            <div className="mt-1 flex min-w-0 items-center gap-1.5 ui-type-code-sm text-text-muted">
              <span className="truncate">{relativePath}</span>
              {meta && (
                <>
                  <span aria-hidden className="shrink-0 opacity-50">
                    ·
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {formatBytes(meta.size)}
                  </span>
                </>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {textual && !loading && !error && !meta?.truncated && (
              <Button
                size="sm"
                variant="ghost"
                icon={
                  editing ? (
                    <Eye className="h-3.5 w-3.5" />
                  ) : (
                    <Pencil className="h-3.5 w-3.5" />
                  )
                }
                onClick={() => setEditing((value) => !value)}
              >
                {editing ? t("assets.kb.previewMode") : t("common.edit")}
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              icon={<ExternalLink className="h-3.5 w-3.5" />}
              onClick={() => void openWithSystem()}
              title={t("assets.kb.openWithSystem")}
            >
              {t("assets.kb.openWithSystem")}
            </Button>
            <CloseButton onClose={() => void requestClose()} />
          </div>
        </header>

        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {loading ? (
            <LoadingState
              size="compact"
              text={t("assets.kb.readingDoc")}
              className="h-full"
            />
          ) : error ? (
            <ErrorState
              size="compact"
              title={t("assets.kb.readFailed")}
              message={error}
              className="h-full"
            />
          ) : !textual ? (
            <EmptyState
              size="compact"
              icon={<FileText />}
              title={t("assets.kb.nonTextTitle")}
              description={t("assets.kb.nonTextHint")}
              action={
                <Button
                  size="sm"
                  icon={<ExternalLink className="h-3.5 w-3.5" />}
                  onClick={() => void openWithSystem()}
                >
                  {t("assets.kb.openWithSystem")}
                </Button>
              }
              className="h-full"
            />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col px-card pb-card pt-3">
              {meta?.truncated && (
                <div className="mb-2.5 shrink-0 rounded-lg border border-border bg-surface-2 p-3 ui-type-note text-text-muted">
                  {t("assets.kb.truncatedHint")}
                </div>
              )}
              {editing ? (
                <>
                  <EditorBar
                    label={
                      <>
                        <FileText className="h-3.5 w-3.5" />
                        {t("assets.kb.docContent")}
                      </>
                    }
                    saving={saving}
                    disabled={!dirty || !!meta?.truncated}
                    onSave={handleSave}
                    marginClass="mb-2.5"
                  />
                  <CodeTextarea
                    value={draft}
                    onChange={setDraft}
                    readOnly={meta?.truncated}
                    minHeightClass="min-h-0"
                    typographyClass="font-mono ui-type-body"
                    className="rounded-xl"
                  />
                </>
              ) : (
                <div
                  className="ui-well min-h-0 flex-1 overflow-auto rounded-xl border border-border/60 p-card"
                >
                  {markdown ? (
                    <MarkdownRenderer content={draft} />
                  ) : (
                    <CodeView
                      code={draft}
                      language={languageForFile(name)}
                      className="min-h-full"
                    />
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

// ============================================================================
// 新建 / 编辑知识库
// ============================================================================

function KnowledgeFormModal({
  open,
  mode,
  asset,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: "create" | "edit";
  asset?: KnowledgeBaseAsset | null;
  onClose: () => void;
  onSaved: (asset: KnowledgeBaseAsset) => void | Promise<void>;
}) {
  const t = useT();
  const [name, setName] = useState(asset?.name ?? "");
  const [description, setDescription] = useState(asset?.description ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initialRef = useRef({ name: "", description: "" });

  useEffect(() => {
    if (!open) return;
    const initial = {
      name: asset?.name ?? "",
      description: asset?.description ?? "",
    };
    initialRef.current = initial;
    setName(initial.name);
    setDescription(initial.description);
    setError(null);
  }, [open, asset]);

  const dirty =
    open &&
    (name !== initialRef.current.name ||
      description !== initialRef.current.description);

  useUnsavedGuard({
    id: "knowledge-base-form",
    label:
      mode === "create" ? t("assets.kb.unsavedNew") : t("assets.kb.unsavedEdit"),
    dirty: dirty && !busy,
  });

  /** 遮罩 / Esc / 取消：有未保存修改时先确认 */
  const requestClose = useDiscardGuard({
    busy,
    dirty,
    message: t("assets.kb.formDiscardMsg"),
    onClose,
  });

  const handleSubmit = async () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const result =
        mode === "create"
          ? await ipc.createKnowledgeBase(name.trim(), description)
          : asset
            ? await ipc.updateKnowledgeBase(asset.id, name.trim(), description)
            : { ok: false as const, error: t("assets.kb.notExist") };

      if (!result.ok) {
        setError(result.error);
        return;
      }

      toast.success(
        mode === "create" ? t("assets.kb.created") : t("assets.kb.saved"),
      );
      await onSaved(result.asset);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      requestClose={requestClose}
      title={mode === "create" ? t("assets.kb.new") : t("assets.kb.edit")}
      width="md"
      description={t("assets.kb.formDesc")}
    >
      <div className="space-y-3">
        <Field
          label={t("assets.kb.fieldName")}
          required
          hint={
            mode === "create"
              ? t("assets.kb.hintCreate")
              : t("assets.kb.hintEdit")
          }
        >
          <TextInput
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              // 中文输入法选词的回车不能当提交
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === "Enter") {
                event.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder={t("assets.kb.namePlaceholder")}
          />
        </Field>

        <Field label={t("assets.kb.fieldDesc")}>
          <TextArea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
            placeholder={t("assets.kb.descPlaceholder")}
            className="resize-y"
          />
        </Field>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-error/40 bg-error-bg p-inset ui-type-note text-error"
        >
          {error}
        </p>
      )}

      <DialogActions>
        <Button onClick={() => void requestClose()} disabled={busy}>
          {t("common.cancel")}
        </Button>
        <Button
          variant="primary"
          onClick={() => void handleSubmit()}
          disabled={!name.trim()}
          loading={busy}
        >
          {mode === "create" ? t("assets.kb.create") : t("assets.kb.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ============================================================================
// 新建文件夹
// ============================================================================

function FolderFormModal({
  open,
  parentLabel,
  onClose,
  onSubmit,
  onCreated,
}: {
  open: boolean;
  parentLabel: string;
  onClose: () => void;
  onSubmit: (name: string) => Promise<string | null>;
  onCreated: () => void | Promise<void>;
}) {
  const t = useT();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName("");
      setError(null);
    }
  }, [open]);

  const dirty = open && name.trim().length > 0;

  /** 遮罩 / Esc / 取消：已输入文件夹名时先确认，保存中不允许关闭 */
  const requestClose = useDiscardGuard({
    busy,
    dirty,
    message: t("assets.kb.formDiscardMsg"),
    onClose,
  });

  const handleCreate = async () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const message = await onSubmit(name.trim());
      if (message) {
        setError(message);
        return;
      }
      await onCreated();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      requestClose={requestClose}
      title={t("assets.kb.newFolder")}
      width="sm"
      description={t("assets.kb.folderParent", {
        parent: parentLabel || t("assets.kb.kbRoot"),
      })}
    >
      <Field
        label={t("assets.kb.fieldName")}
        required
        hint={error ? <span className="text-error">{error}</span> : undefined}
      >
        <TextInput
          autoFocus
          aria-invalid={error ? true : undefined}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            if (error) setError(null);
          }}
          onKeyDown={(event) => {
            // 中文输入法选词的回车不能当提交
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter") {
              event.preventDefault();
              void handleCreate();
            }
          }}
          placeholder={t("assets.kb.folderPlaceholder")}
        />
      </Field>

      <DialogActions>
        <Button onClick={() => void requestClose()} disabled={busy}>
          {t("common.cancel")}
        </Button>
        <Button
          variant="primary"
          onClick={() => void handleCreate()}
          disabled={!name.trim()}
          loading={busy}
        >
          {t("assets.kb.create")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ============================================================================
// 小件
// ============================================================================

function EmptyKnowledge({ onCreate }: { onCreate: () => void }) {
  const t = useT();
  return (
    <EmptyState
      icon={<Library />}
      title={t("assets.kb.emptyTitle")}
      description={t("assets.kb.emptyDesc")}
      action={
        <Button
          variant="primary"
          onClick={onCreate}
          icon={<Plus className="h-4 w-4" />}
        >
          {t("assets.kb.new")}
        </Button>
      }
    />
  );
}

function EmptyDocuments({
  onUpload,
  onUploadFolder,
  uploading,
}: {
  onUpload: () => void;
  onUploadFolder: () => void;
  uploading: UploadKind | null;
}) {
  const t = useT();
  return (
    <EmptyBlock
      icon={<FileText />}
      title={t("assets.kb.emptyFolderTitle")}
      description={t("assets.kb.emptyFolderDesc")}
      action={
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            loading={uploading === "folders"}
            disabled={uploading !== null}
            icon={<FolderUp className="h-4 w-4" />}
            onClick={onUploadFolder}
          >
            {t("assets.kb.uploadFolder")}
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={uploading === "files"}
            disabled={uploading !== null}
            icon={<Upload className="h-4 w-4" />}
            onClick={onUpload}
          >
            {t("assets.kb.uploadFiles")}
          </Button>
        </div>
      }
    />
  );
}


export {
  KnowledgePreview,
  KnowledgeFormModal,
  FolderFormModal,
  EmptyKnowledge,
  EmptyDocuments,
};
