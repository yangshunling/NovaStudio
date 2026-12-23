/**
 * 智能组织状态
 *
 * 组织快照（公司 / 部门 / 员工归属）统一从这里读取，
 * 并同步员工归属字段给数字员工 store。
 */

import { create } from "zustand";
import type { OrgPlacementInput, OrgSummary } from "@shared/types";
import { ipc } from "../lib/ipc";
import { toMessage } from "../lib/utils";
import { useEmployeesStore } from "./employees";

interface OrgState {
  summary: OrgSummary | null;
  loaded: boolean;
  loading: boolean;
  error: string | null;
  load: (force?: boolean) => Promise<void>;
  createCompany: (name: string) => Promise<void>;
  updateCompany: (input: { name: string }) => Promise<void>;
  createUnit: (name: string, parentId: string) => Promise<void>;
  updateUnit: (input: { id: string; name: string; parentId: string }) => Promise<void>;
  deleteUnit: (id: string) => Promise<void>;
  placeEmployee: (input: OrgPlacementInput) => Promise<void>;
}

let inFlight: Promise<void> | null = null;

/** 员工归属字段同步给数字员工 store（员工页看到最新所属组织 / 直接上级） */
function applySummary(summary: OrgSummary): void {
  useEmployeesStore.setState((state) =>
    state.loaded ? { employees: summary.employees } : {},
  );
}

export const useOrgStore = create<OrgState>((set, get) => {
  const apply = (summary: OrgSummary): void => {
    applySummary(summary);
    set({ summary, loaded: true, error: null, loading: false });
  };

  return {
    summary: null,
    loaded: false,
    loading: false,
    error: null,

    load: (force = false) => {
      if (inFlight) return inFlight;
      if (get().loaded && !force) return Promise.resolve();
      set({ loading: true });
      const run = (async () => {
        try {
          const summary = await ipc.getOrg();
          apply(summary);
        } catch (err) {
          set({ error: toMessage(err), loaded: true, loading: false });
        }
      })().finally(() => {
        if (inFlight === run) inFlight = null;
      });
      inFlight = run;
      return run;
    },

    createCompany: async (name) => {
      apply(await ipc.createOrgCompany(name));
    },

    updateCompany: async (input) => {
      apply(await ipc.updateOrgCompany(input));
    },

    createUnit: async (name, parentId) => {
      apply(await ipc.createOrgUnit(name, parentId));
    },

    updateUnit: async (input) => {
      apply(await ipc.updateOrgUnit(input));
    },

    deleteUnit: async (id) => {
      apply(await ipc.deleteOrgUnit(id));
    },

    placeEmployee: async (input) => {
      apply(
        await ipc.placeOrgEmployee(
          input.employeeId,
          input.orgUnitId,
          input.managerId,
        ),
      );
    },

  };
});
