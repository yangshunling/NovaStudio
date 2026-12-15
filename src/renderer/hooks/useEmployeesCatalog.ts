/**
 * 数字员工目录
 *
 * store 已经做了 in-flight 合并与「已加载不重复扫」，这里只把
 * 「读取切片 + 首次挂载时加载」收成一行，避免每个用到员工的组件
 * 都手写 useEffect(() => void loadEmployees(), [loadEmployees])。
 */

import { useCallback, useEffect } from "react";
import { useEmployeesStore } from "../stores/employees";

export function useEmployeesCatalog() {
  const employees = useEmployeesStore((s) => s.employees);
  const loading = useEmployeesStore((s) => s.loading);
  const error = useEmployeesStore((s) => s.error);
  const load = useEmployeesStore((s) => s.load);

  useEffect(() => {
    void load();
  }, [load]);

  const reload = useCallback(() => {
    void load(true);
  }, [load]);

  return { employees, loading, error, reload };
}
