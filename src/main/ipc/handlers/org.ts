/**
 * 智能组织相关 IPC：公司快照 / 创建与改名公司 / 部门增删改 / 员工归属与汇报线
 */

import { getDbContext } from "../../db/default-context";
import {
  createCompany,
  createOrgUnit,
  deleteOrgUnit,
  getOrgSummary,
  placeEmployee,
  updateCompany,
  updateOrgUnit,
} from "../../org/service";
import { handle } from "../register";

export function registerOrgHandlers(): void {
  handle("org:get", () => getOrgSummary(getDbContext()));

  handle("org:createCompany", ({ name }) =>
    createCompany(getDbContext(), name),
  );

  handle("org:updateCompany", ({ name }) =>
    updateCompany(getDbContext(), name),
  );

  handle("org:createUnit", ({ name, parentId }) =>
    createOrgUnit(getDbContext(), { name, parentId }),
  );

  handle("org:updateUnit", ({ id, name, parentId }) =>
    updateOrgUnit(getDbContext(), { id, name, parentId }),
  );

  handle("org:deleteUnit", ({ id }) => deleteOrgUnit(getDbContext(), id));

  handle("org:placeEmployee", (input) =>
    placeEmployee(getDbContext(), input),
  );
}
