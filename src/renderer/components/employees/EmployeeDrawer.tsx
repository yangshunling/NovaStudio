/**
 * 数字员工编辑抽屉
 *
 * 从右侧滑出，按「基本资料 / MCP / 技能 / 知识库」分标签编辑。
 * 系统提示词属于基本资料（不做单独标签页）。
 * 新建与编辑共用同一份草稿状态；保存时才写入 SQLite。
 *
 * 头像在渲染进程读取：经 canvas 裁剪为 256×256 的 WebP data URL，
 * 避免把原图整张塞进数据库。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Eraser,
  Library,
  Plug,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { ipc } from "../../lib/ipc";
import { confirmDialog } from "../../stores/confirm";
import { useDiscardGuard } from "../../hooks/useDiscardGuard";
import {
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerFooter,
  DrawerHeader,
} from "../ui/Drawer";
import { Button } from "../ui/Button";
import { Tooltip } from "../ui/Tooltip";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { Field, TextArea, TextInput } from "../ui/Field";
import { Select, type SelectOption } from "../ui/Select";
import { useOrgStore } from "../../stores/org";
import { isDescendant } from "../organization/OrgChart";
import { EmployeeAvatar } from "./EmployeeAvatar";
import { KnowledgeTab } from "./knowledge/KnowledgeTab";
import { McpTab } from "./mcp/McpTab";
import { SkillsTab } from "./skills/SkillsTab";
import { toEmployeeDraft } from "../../lib/employee-draft";
import type {
  DigitalEmployee,
  DigitalEmployeeDraft,
  OrgSummary,
} from "@shared/types";
import { errorMessage } from "@shared/error";
import { t as translate, useT } from "../../i18n";

// ============================================================================
// 常量与类型
// ============================================================================

/** rootId 及其全部下级部门的 id 集合；未选部门时返回空集合 */
function collectUnitScope(
  summary: OrgSummary | null,
  rootId: string,
): Set<string> {
  const set = new Set<string>();
  if (!summary || !rootId) return set;
  set.add(rootId);
  const companyId = summary.company?.id ?? "";
  let changed = true;
  while (changed) {
    changed = false;
    for (const unit of summary.units) {
      const parentId = unit.parentId || companyId;
      if (set.has(parentId) && !set.has(unit.id)) {
        set.add(unit.id);
        changed = true;
      }
    }
  }
  return set;
}

type TabId = "profile" | "mcp" | "skills" | "knowledge";

const TABS: ReadonlyArray<{
  id: TabId;
  labelKey: TranslationKey;
  icon: LucideIcon;
}> = [
  { id: "profile", labelKey: "assets.emp.tabs.profile", icon: UserRound },
  { id: "mcp", labelKey: "assets.emp.tabs.mcp", icon: Plug },
  { id: "skills", labelKey: "assets.emp.tabs.skills", icon: Sparkles },
  { id: "knowledge", labelKey: "assets.emp.tabs.knowledge", icon: Library },
];
import type { TranslationKey } from "@shared/i18n";

const MAX_AVATAR_BYTES = 8 * 1024 * 1024;
/** 系统提示词文本域的最小高度 */
const PROMPT_MIN_HEIGHT_CLASS = "min-h-60";

/** 草稿默认值 */
function emptyDraft(): DigitalEmployeeDraft {
  return {
    name: "",
    role: "",
    description: "",
    avatar: null,
    systemPrompt: "",
    mcpServers: [],
    skills: [],
    knowledgeBases: [],
    enabled: true,
    orgUnitId: null,
    managerId: null,
  };
}

// ============================================================================
// 主组件
// ============================================================================

interface EmployeeDrawerProps {
  /** null 表示新建 */
  employee: DigitalEmployee | null;
  onClose: () => void;
  /** 保存 / 删除成功后刷新列表 */
  onSaved: () => void | Promise<void>;
}

export function EmployeeDrawer({
  employee,
  onClose,
  onSaved,
}: EmployeeDrawerProps) {
  const t = useT();
  /** 打开抽屉时的快照：用于判断草稿是否真的有改动 */
  const initialDraft = useRef<DigitalEmployeeDraft>(
    employee ? toEmployeeDraft(employee) : emptyDraft(),
  );
  const [draft, setDraft] = useState<DigitalEmployeeDraft>(() =>
    initialDraft.current,
  );
  const [tab, setTab] = useState<TabId>("profile");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const avatarInputRef = useRef<HTMLInputElement>(null);

  const update = (fields: Partial<DigitalEmployeeDraft>) =>
    setDraft((current) => ({ ...current, ...fields }));

  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(initialDraft.current),
    [draft],
  );

  /**
   * 遮罩 / Esc / 右上角关闭：有未保存修改时先确认。
   * 保存或删除成功走 onClose，不经过这里。
   */
  const requestClose = useDiscardGuard({
    busy: saving,
    dirty,
    message: t("assets.emp.unsavedMsg"),
    onClose,
  });

  const handleAvatarFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      setError(t("assets.emp.selectImage"));
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setError(t("assets.emp.avatarTooLarge"));
      return;
    }
    try {
      update({ avatar: await resizeImage(file, 256) });
      setError(null);
    } catch {
      setError(t("assets.emp.avatarReadFailed"));
    }
  };

  const handleSave = async () => {
    const name = draft.name.trim();
    if (!name || saving) return;

    setSaving(true);
    setError(null);
    try {
      const payload = { ...draft, name };
      // 保存只落库；员工目录在下次运行前按最新定义物化
      if (employee) {
        const updated = await ipc.updateEmployee(employee.id, payload);
        if (!updated) {
          setError(t("common.recordGone"));
          setSaving(false);
          return;
        }
      } else {
        await ipc.createEmployee(payload);
      }
      await onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!employee || saving) return;
    const confirmed = await confirmDialog({
      title: t("assets.emp.deleteTitle", { name: employee.name }),
      message: t("assets.emp.deleteIrreversible"),
      confirmLabel: t("common.delete"),
      tone: "danger",
    });
    if (!confirmed) return;

    try {
      const removed = await ipc.deleteEmployee(employee.id);
      if (!removed) {
        setError(t("common.recordGone"));
        return;
      }
      await onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  // 员工本身不绑定 Agent，所有能力标签页始终可见；
  // 运行时是否支持由工作流节点选择的 Agent 决定。
  const visibleTabs = TABS;

  return (
    <Drawer
      onClose={onClose}
      requestClose={requestClose}
      ariaLabel={
        employee ? t("assets.emp.ariaEdit") : t("assets.emp.ariaCreate")
      }
      width="md"
    >
      {/* 头部：当前员工身份 */}
      <DrawerHeader>
        <EmployeeAvatar employee={draft} size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate ui-type-item font-medium text-text">
              {draft.name.trim() ||
                (employee
                  ? t("assets.emp.unnamed")
                  : t("assets.emp.ariaCreate"))}
            </span>
            {!draft.enabled && (
              <span className="shrink-0 ui-type-sub text-text-muted">
                {t("assets.emp.disabled")}
              </span>
            )}
          </div>
          <div className="truncate ui-type-sub text-text-muted">
            {draft.role.trim() || t("assets.emp.roleFallback")}
          </div>
        </div>
        <DrawerCloseButton onClose={requestClose} />
      </DrawerHeader>

        {/* 标签栏 */}
        <div className="shrink-0 border-b border-border px-2 py-2">
          <SegmentedTabs
            value={tab}
            onChange={setTab}
            options={visibleTabs.map(({ id, labelKey, icon: Icon }) => ({
              id,
              label: t(labelKey),
              icon: <Icon className="h-3.5 w-3.5" />,
              count:
                id === "mcp"
                  ? draft.mcpServers.length
                  : id === "skills"
                    ? draft.skills.length
                    : id === "knowledge"
                      ? draft.knowledgeBases.length
                      : undefined,
            }))}
          />
        </div>

        {/* 标签内容 */}
        <DrawerBody>
          {tab === "profile" && (
            <ProfileTab
              employeeId={employee?.id ?? null}
              draft={draft}
              update={update}
              onPickAvatar={() => avatarInputRef.current?.click()}
            />
          )}
          {tab === "mcp" && (
            <McpTab
              servers={draft.mcpServers}
              onChange={(mcpServers) => update({ mcpServers })}
            />
          )}
          {tab === "skills" && (
            <SkillsTab
              skills={draft.skills}
              onChange={(skills) => update({ skills })}
            />
          )}
          {tab === "knowledge" && (
            <KnowledgeTab
              bases={draft.knowledgeBases}
              onChange={(knowledgeBases) => update({ knowledgeBases })}
            />
          )}
        </DrawerBody>

        {/* 底部：删除 / 取消 / 保存 */}
        <DrawerFooter>
          <div className="flex min-w-0 items-center gap-1">
            {employee && (
              <Button
                size="sm"
                variant="dangerLink"
                onClick={handleDelete}
                disabled={saving}
                icon={<Trash2 className="h-4 w-4" />}
              >
                {t("assets.emp.deleteEmployee")}
              </Button>
            )}
          </div>
          <div className="flex min-w-0 items-center gap-2">
            {error && (
              <Tooltip content={error}>
                <span
                  role="alert"
                  tabIndex={0}
                  aria-label={error}
                  className="max-w-56 truncate ui-type-sub text-error"
                >
                  {error}
                </span>
              </Tooltip>
            )}
            <Button onClick={() => void requestClose()} disabled={saving}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="primary"
              onClick={handleSave}
              disabled={!draft.name.trim()}
              loading={saving}
            >
              {t("common.save")}
            </Button>
          </div>
        </DrawerFooter>

        {/* 隐藏的文件选择器 */}
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void handleAvatarFile(file);
          }}
        />
    </Drawer>
  );
}

// ============================================================================
// 基本资料
// ============================================================================

function ProfileTab({
  employeeId,
  draft,
  update,
  onPickAvatar,
}: {
  /** null 表示新建员工 */
  employeeId: string | null;
  draft: DigitalEmployeeDraft;
  update: (fields: Partial<DigitalEmployeeDraft>) => void;
  onPickAvatar: () => void;
}) {
  const t = useT();
  const orgSummary = useOrgStore((s) => s.summary);
  const loadOrg = useOrgStore((s) => s.load);
  useEffect(() => {
    void loadOrg();
  }, [loadOrg]);

  const deptId = draft.orgUnitId ?? "";
  const managerId = draft.managerId ?? "";

  const deptOptions: SelectOption[] = useMemo(() => {
    const options: SelectOption[] = [
      { value: "", label: t("org.dept.unassigned") },
    ];
    if (orgSummary?.company) {
      options.push(
        { value: orgSummary.company.id, label: t("org.dept.root") },
        ...orgSummary.units.map((unit) => ({
          value: unit.id,
          label: unit.name,
        })),
      );
    }
    return options;
  }, [orgSummary, t]);

  /** deptId 及其全部下级部门的 id 集合（未选部门时为空） */
  const deptScopeIds = useMemo(
    () => collectUnitScope(orgSummary, deptId),
    [orgSummary, deptId],
  );

  /** 直接上级候选人：来自当前所选部门及其全部下级部门 */
  const managerOptions: SelectOption[] = useMemo(() => {
    const options: SelectOption[] = [];
    if (orgSummary && deptId) {
      const selfId = employeeId;
      for (const candidate of orgSummary.employees) {
        if (!candidate.orgUnitId || !deptScopeIds.has(candidate.orgUnitId)) {
          continue;
        }
        if (selfId && candidate.id === selfId) continue;
        if (selfId && isDescendant(orgSummary.employees, candidate.id, selfId)) {
          continue;
        }
        options.push({
          value: candidate.id,
          label: `${candidate.name} · ${candidate.role || "—"}`,
        });
      }
    }
    return options;
  }, [orgSummary, deptId, deptScopeIds, employeeId, t]);

  return (
    <div className="space-y-5">
      {/* 头像 */}
      <div className="flex flex-wrap items-center gap-4">
        <EmployeeAvatar employee={draft} size={72} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              icon={<Upload className="h-3.5 w-3.5" />}
              onClick={onPickAvatar}
            >
              {t("assets.emp.uploadAvatar")}
            </Button>
            {draft.avatar && (
              <Button
                variant="ghost"
                size="sm"
                icon={<Eraser className="h-3.5 w-3.5" />}
                onClick={() => update({ avatar: null })}
              >
                {t("assets.emp.remove")}
              </Button>
            )}
          </div>
          <p className="mt-1.5 ui-type-sub text-text-muted">
            {t("assets.emp.avatarHint")}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t("assets.emp.name")} required>
          <TextInput
            value={draft.name}
            onChange={(event) => update({ name: event.target.value })}
            placeholder={t("assets.emp.namePlaceholder")}
            autoFocus
          />
        </Field>
        <Field label={t("assets.emp.role")}>
          <TextInput
            value={draft.role}
            onChange={(event) => update({ role: event.target.value })}
            placeholder={t("assets.emp.rolePlaceholder")}
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t("org.drawer.dept")}>
          <Select
            value={deptId}
            onChange={(next) => {
              // 切换部门后，原上级若不在新部门（含下级部门）中则清空
              const scope = collectUnitScope(orgSummary, next);
              const managerStillValid =
                Boolean(next) &&
                Boolean(managerId) &&
                Boolean(
                  orgSummary?.employees.some(
                    (candidate) =>
                      candidate.id === managerId &&
                      Boolean(candidate.orgUnitId) &&
                      scope.has(candidate.orgUnitId!),
                  ),
                );
              update({
                orgUnitId: next || null,
                ...(managerStillValid ? {} : { managerId: null }),
              });
            }}
            options={deptOptions}
            placeholder={t("org.drawer.dept")}
            aria-label={t("org.drawer.dept")}
            className="ui-ring h-control-lg w-full rounded-lg bg-input-bg px-2.5 text-text ui-type-body"
            minMenuWidth={220}
          />
        </Field>
        <Field label={t("org.drawer.manager")}>
          <Select
            value={managerId}
            onChange={(next) => update({ managerId: next || null })}
            options={managerOptions}
            disabled={!deptId}
            placeholder={t("org.dept.managerPlaceholder")}
            aria-label={t("org.drawer.manager")}
            className="ui-ring h-control-lg w-full rounded-lg bg-input-bg px-2.5 text-text ui-type-body disabled:opacity-50"
            minMenuWidth={220}
          />
        </Field>
      </div>

      <div>
        <Field
          label={t("assets.emp.systemPrompt")}
          hint={t("assets.emp.systemPromptHint")}
        >
          <TextArea
            value={draft.systemPrompt}
            onChange={(event) => update({ systemPrompt: event.target.value })}
            rows={12}
            placeholder={t("assets.emp.systemPromptPlaceholder")}
            className={`${PROMPT_MIN_HEIGHT_CLASS} resize-y ui-type-code`}
          />
        </Field>
        <div className="mt-1 text-right ui-type-sub text-text-muted">
          {t("assets.emp.chars", { count: draft.systemPrompt.length })}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 文件处理
// ============================================================================

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () =>
      reject(reader.error ?? new Error(translate("assets.emp.fileReadFailed")));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(translate("assets.emp.imageDecodeFailed")));
    image.src = src;
  });
}

/**
 * 把图片居中裁剪为正方形并压缩成 WebP data URL。
 * 头像只需要展示用的尺寸，存原图会让数据库迅速膨胀。
 */
async function resizeImage(file: File, size: number): Promise<string> {
  const source = await readAsDataUrl(file);
  const image = await loadImage(source);

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext("2d");
  if (!context) return source;

  const scale = Math.max(size / image.width, size / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  context.drawImage(
    image,
    (size - width) / 2,
    (size - height) / 2,
    width,
    height,
  );

  return canvas.toDataURL("image/webp", 0.85);
}
