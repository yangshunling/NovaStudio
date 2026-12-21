import { useCallback, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type {
  DigitalEmployee,
  MemoryDraft,
  MemoryItem,
  MemoryScopeKind,
  Project,
} from "@shared/types";
import type { TFunction } from "../../../i18n";
import { ipc } from "../../../lib/ipc";
import { toMessage } from "../../../lib/utils";
import { toast } from "../../../stores/toast";
import {
  defaultKindFor,
  draftFromItem,
  kindsForScope,
  type MemoryEditing,
  type MemoryViewKey,
} from "./shared";

interface UseMemoryEditorOptions {
  t: TFunction;
  view: MemoryViewKey;
  projectScope: string;
  employeeScope: string;
  projects: Project[];
  employees: DigitalEmployee[];
  projectById: Map<string, Project>;
  employeeById: Map<string, DigitalEmployee>;
  replaceMemory: (updated: MemoryItem) => void;
  setGlobalItems: Dispatch<SetStateAction<MemoryItem[]>>;
  setProjectItems: Dispatch<SetStateAction<MemoryItem[]>>;
  setEmployeeItems: Dispatch<SetStateAction<MemoryItem[]>>;
}

export function useMemoryEditor({
  t,
  view,
  projectScope,
  employeeScope,
  projects,
  employees,
  projectById,
  employeeById,
  replaceMemory,
  setGlobalItems,
  setProjectItems,
  setEmployeeItems,
}: UseMemoryEditorOptions) {
  const [editing, setEditing] = useState<MemoryEditing>(null);
  const [draft, setDraft] = useState<MemoryDraft>(() => ({
    kind: "feedback",
    content: "",
    importance: 3,
    pinned: false,
  }));
  const [targetKind, setTargetKind] = useState<MemoryScopeKind>("global");
  const [targetScopeId, setTargetScopeId] = useState("");
  const [saving, setSaving] = useState(false);
  /** 打开弹窗时的初始快照：用于判断是否有未保存修改 */
  const initialRef = useRef<{
    draft: MemoryDraft;
    targetKind: MemoryScopeKind;
    targetScopeId: string;
  } | null>(null);

  // ---- 弹窗 ----
  const openCreate = () => {
    let kind: MemoryScopeKind = "global";
    let scopeId = "";
    if (view === "projects") {
      kind = "project";
      scopeId =
        projectScope !== "all" ? projectScope : (projects[0]?.id ?? "");
    } else if (view === "employees") {
      kind = "employee";
      scopeId =
        employeeScope !== "all" ? employeeScope : (employees[0]?.id ?? "");
    }
    const initialDraft: MemoryDraft = {
      kind: defaultKindFor(kind),
      content: "",
      importance: 3,
      pinned: false,
    };
    setTargetKind(kind);
    setTargetScopeId(scopeId);
    setDraft(initialDraft);
    initialRef.current = {
      draft: initialDraft,
      targetKind: kind,
      targetScopeId: kind === "global" ? "" : scopeId,
    };
    setEditing({ mode: "create" });
  };

  const openEdit = useCallback((item: MemoryItem) => {
    const initialDraft = draftFromItem(item);
    setTargetKind(item.scopeKind);
    setTargetScopeId(item.scopeId);
    setDraft(initialDraft);
    initialRef.current = {
      draft: initialDraft,
      targetKind: item.scopeKind,
      targetScopeId: item.scopeKind === "global" ? "" : item.scopeId,
    };
    setEditing({ mode: "edit", item });
  }, []);

  /** 弹窗内是否有尚未保存的修改（正文、分类、重要度、置顶或保存目标） */
  const dirty = (() => {
    const initial = initialRef.current;
    if (!editing || !initial) return false;
    if (JSON.stringify(draft) !== JSON.stringify(initial.draft)) return true;
    if (editing.mode === "edit") return false;
    return (
      targetKind !== initial.targetKind ||
      (targetKind === "global" ? "" : targetScopeId) !== initial.targetScopeId
    );
  })();

  const closeDialog = () => {
    if (saving) return;
    setEditing(null);
  };

  const changeTargetKind = (nextKind: MemoryScopeKind) => {
    setTargetKind(nextKind);
    if (nextKind === "project") {
      setTargetScopeId((current) =>
        current && projectById.has(current) ? current : (projects[0]?.id ?? ""),
      );
    } else if (nextKind === "employee") {
      setTargetScopeId((current) =>
        current && employeeById.has(current)
          ? current
          : (employees[0]?.id ?? ""),
      );
    } else {
      setTargetScopeId("");
    }
    setDraft((current) => {
      const allowed = kindsForScope(nextKind) as readonly string[];
      return allowed.includes(current.kind)
        ? current
        : { ...current, kind: defaultKindFor(nextKind) };
    });
  };

  const targetMissing =
    (targetKind === "project" && !targetScopeId) ||
    (targetKind === "employee" && !targetScopeId);

  const save = async () => {
    if (!editing || saving || targetMissing) return;
    setSaving(true);
    try {
      if (editing.mode === "create") {
        const created = await ipc.createMemory({
          scopeKind: targetKind,
          scopeId: targetKind === "global" ? "" : targetScopeId,
          draft,
        });
        if (created.scopeKind === "global") {
          setGlobalItems((prev) => [created, ...prev]);
        } else if (created.scopeKind === "project") {
          setProjectItems((prev) => [created, ...prev]);
        } else {
          setEmployeeItems((prev) => [created, ...prev]);
        }
        toast.success(t("memory.toast.created"));
      } else {
        /*
         * 仅在用户于弹窗内改动了置顶开关时才提交 pinned；未改动时缺省，
         * 由宿主保留当前值，避免弹窗打开期间列表置顶的变更被旧快照覆盖。
         */
        const update =
          draft.pinned !== editing.item.pinned
            ? {
                kind: draft.kind,
                content: draft.content,
                importance: draft.importance,
                pinned: draft.pinned,
              }
            : {
                kind: draft.kind,
                content: draft.content,
                importance: draft.importance,
              };
        const updated = await ipc.updateMemory(editing.item.id, update);
        if (!updated) throw new Error(t("memory.error.duplicate"));
        replaceMemory(updated);
        toast.success(t("memory.toast.saved"));
      }
      setEditing(null);
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return {
    editing,
    draft,
    setDraft,
    targetKind,
    targetScopeId,
    setTargetScopeId,
    saving,
    targetMissing,
    dirty,
    openCreate,
    openEdit,
    closeDialog,
    changeTargetKind,
    save,
  };
}
