/**
 * MCP 资产页
 *
 * MCP 定义统一存放在 Claude 配置中，所有条目都可以编辑并直接写回文件。
 * 差异在于 MCP 编辑的是服务定义（命令 / 参数 / env / URL / headers），
 * 运行时由 Nova 渲染成目标 Agent 的配置，而不是复制目录。
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FolderOpen,
  KeyRound,
  Plug,
  Plus,
  Server,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import { ipc } from "../../lib/ipc";
import { dirName, formatJson, toMessage } from "../../lib/utils";
import { useAssetCatalog, useMcpServersStore } from "../../stores/assets";
import { useFilteredList } from "../../hooks/useFilteredList";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import { confirmDiscardChanges } from "../../hooks/useDiscardGuard";
import { useUnsavedGuard } from "../../lib/unsaved-guard";
import { countUsage } from "../../stores/employees";
import { useEmployeesCatalog } from "../../hooks/useEmployeesCatalog";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import { formatAssetTime, Meta, Tag } from "../asset/AssetUi";
import { CodeTextarea, EditorBar } from "../asset/EditorUi";
import { Field, TextInput } from "../ui/Field";
import { Pill } from "../ui/Pill";
import { Tooltip } from "../ui/Tooltip";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Button } from "../ui/Button";
import { TextButton } from "../ui/TextButton";
import { RefreshButton } from "../ui/RefreshButton";
import { EmptyState, ErrorState, FilterEmpty } from "../ui/EmptyState";
import { SkeletonCardGrid } from "../ui/Skeleton";
import { Page, PageBody, PageHeader } from "../ui/Page";
import { SearchInput } from "../ui/SearchInput";
import {
  CARD_DESCRIPTION,
  CARD_META,
  CARD_SHELL,
  CARD_TITLE,
  cardIconTile,
  CARD_GRID_CLASS,
} from "../ui/cardStyles";
import {
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerFooter,
  DrawerHeader,
} from "../ui/Drawer";
import { MCP_TRANSPORT_CLASS, MCP_TRANSPORT_LABEL } from "./presentation";
import type {
  DigitalEmployee,
  McpServerAsset,
  McpTestResult,
} from "@shared/types";

// ============================================================================
// 常量
// ============================================================================

/** 新建时的定义模板：直接书写 mcpServers[name] 的值 */
const DEFAULT_DEFINITION = JSON.stringify(
  {
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-filesystem", "."],
    env: {},
  },
  null,
  2,
);

// ============================================================================
// 页面
// ============================================================================

export function McpView() {
  const t = useT();
  const { employees } = useEmployeesCatalog();
  // MCP 配置在启动时已读取过一次，切换页面直接读缓存
  const { items: servers, loading, error, reload } =
    useAssetCatalog(useMcpServersStore);
  const [query, setQuery] = useState("");
  const [drawer, setDrawer] = useState<
    { mode: "create" } | { mode: "view"; id: string } | null
  >(null);
  const [importOpen, setImportOpen] = useState(false);

  /**
   * 抽屉自己的「是否可丢弃草稿」检查。
   *
   * 抽屉以 key 区分当前对象：父组件直接 setDrawer 会重新挂载子组件，
   * 草稿在子组件内部，父组件无法感知 —— 必须让子组件在切换前表态。
   */
  const drawerGuard = useRef<(() => Promise<boolean>) | null>(null);

  const changeDrawer = async (
    next: { mode: "create" } | { mode: "view"; id: string } | null,
  ) => {
    if (drawer && drawerGuard.current) {
      if (!(await drawerGuard.current())) return;
    }
    setDrawer(next);
  };

  const usageCount = useMemo(
    () => countUsage(employees, (employee) => employee.mcpServers),
    [employees],
  );

  const filtered = useFilteredList(servers, query, (server) => [
    server.name,
    server.slug,
    server.description,
  ]);

  const active =
    drawer?.mode === "view"
      ? servers.find((server) => server.id === drawer.id) ?? null
      : null;

  return (
    <Page>
      {/* 顶栏 */}
      <PageHeader
        title={t("mcp.title")}
        count={servers.length}
        countSuffix={t("mcp.countSuffix")}
        icon={<Server className="h-4 w-4" />}
        actions={
          <>
            {servers.length > 0 && (
              <SearchInput
                widthClass="w-56"
                value={query}
                onChange={setQuery}
                placeholder={t("mcp.searchPlaceholder")}
              />
            )}

            <RefreshButton
              loading={loading}
              label={t("mcp.refresh")}
              onClick={reload}
            />

            <Button
              onClick={() => setImportOpen(true)}
              icon={<Upload className="h-4 w-4" />}
            >
              {t("mcp.import")}
            </Button>

            <Button
              variant="primary"
              onClick={() => void changeDrawer({ mode: "create" })}
              icon={<Plus className="h-4 w-4" />}
            >
              {t("mcp.new")}
            </Button>
          </>
        }
      />

      {/* 列表 */}
      <PageBody>
          {loading && servers.length === 0 ? (
            <SkeletonCardGrid label={t("mcp.scanning")} />
          ) : error && servers.length === 0 ? (
            <ErrorState message={error} onRetry={reload} />
          ) : servers.length === 0 ? (
            <EmptyMcp
              onImport={() => setImportOpen(true)}
              onCreate={() => void changeDrawer({ mode: "create" })}
            />
          ) : filtered.length === 0 ? (
            <FilterEmpty
              title={t("mcp.filterEmpty", { query })}
              onClear={() => setQuery("")}
            />
          ) : (
            <div className={CARD_GRID_CLASS}>
              {filtered.map((server) => (
                <McpCard
                  key={server.id}
                  server={server}
                  usage={usageCount.get(server.id) ?? 0}
                  onOpen={() => void changeDrawer({ mode: "view", id: server.id })}
                />
              ))}
            </div>
          )}
      </PageBody>

      {drawer && (drawer.mode === "create" || active) && (
        <McpDrawer
          key={drawer.mode === "view" ? drawer.id : "new"}
          server={active}
          creating={drawer.mode === "create"}
          employees={employees}
          onClose={() => setDrawer(null)}
          onDirtyGuardChange={(guard) => {
            drawerGuard.current = guard;
          }}
          onSaved={async () => {
            reload();
            setDrawer(null);
          }}
        />
      )}

      <ImportMcpModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={async () => {
          reload();
          setImportOpen(false);
        }}
      />
    </Page>
  );
}

// ============================================================================
// 卡片
// ============================================================================

function McpCard({
  server,
  usage,
  onOpen,
}: {
  server: McpServerAsset;
  usage: number;
  onOpen: () => void;
}) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  // stdio 展示命令，http / sse 展示端点：这是区分同类服务最有效的一行
  const endpoint =
    server.transport === "stdio"
      ? [server.command, ...server.args].filter(Boolean).join(" ")
      : server.url;

  return (
    <button
      type="button"
      onClick={onOpen}
      className={`${CARD_SHELL} border-l-2 border-l-accent/50`}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className={cardIconTile("accent")}>
          <Server className="h-5 w-5" />
        </span>
        {/* 命令 / 端点常常很长：容器必须 min-w-0 + overflow-hidden，
            再配合 truncate 才会真的出省略号，而不是顶破卡片宽度 */}
        <div className="min-w-0 flex-1 overflow-hidden">
          <h3 className={CARD_TITLE}>{server.name}</h3>
          <Tooltip content={endpoint}>
            <p
              tabIndex={0}
              aria-label={endpoint}
              className="mt-0.5 truncate ui-type-code-sm text-text-muted"
            >
              {endpoint || t("mcp.noCommand")}
            </p>
          </Tooltip>
        </div>
        <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-text-muted opacity-0 transition-opacity group-hover:opacity-100" />
      </div>

      <p className={`mt-2.5 ${CARD_DESCRIPTION}`}>
        {server.description || t("common.noDescription")}
      </p>

      <div className={CARD_META}>
        <Pill toneClassName={MCP_TRANSPORT_CLASS[server.transport]}>
          {MCP_TRANSPORT_LABEL[server.transport]}
        </Pill>
        {server.hasSecrets && (
          <Tag
            icon={KeyRound}
            tone="warning"
            title={t("mcp.secretsTitle")}
          >
            {t("mcp.hasSecrets")}
          </Tag>
        )}
        {!server.valid && (
          <Tag
            icon={AlertTriangle}
            tone="error"
            title={server.problems.join("\n")}
          >
            {t("common.needAttention")}
          </Tag>
        )}
        {usage > 0 && (
          <Tag
            icon={Users}
            tone="success"
            title={t("mcp.usageTitle")}
          >
            {t("common.employeeCount", { count: usage })}
          </Tag>
        )}
        <span className="ml-auto shrink-0 ui-type-sub tabular-nums text-text-muted">
          {formatAssetTime(server.updatedAt, locale)}
        </span>
      </div>
    </button>
  );
}

// ============================================================================
// 详情 / 编辑抽屉
// ============================================================================

function McpDrawer({
  server,
  creating,
  employees,
  onClose,
  onDirtyGuardChange,
  onSaved,
}: {
  server: McpServerAsset | null;
  creating: boolean;
  employees: DigitalEmployee[];
  onClose: () => void;
  /** 把「能否丢弃草稿」交给父组件：切换对象会换 key 重挂载本组件 */
  onDirtyGuardChange?: (guard: (() => Promise<boolean>) | null) => void;
  onSaved: () => Promise<void>;
}) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const initialName = server?.slug ?? "";
  const initialDefinition = server
    ? formatJson(server.definition)
    : DEFAULT_DEFINITION;
  const [name, setName] = useState(initialName);
  const [definition, setDefinition] = useState(initialDefinition);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<McpTestResult | null>(null);
  /** 请求序号：测试期间修改草稿时丢弃旧结果，避免结果与当前内容错配 */
  const testTokenRef = useRef(0);

  const usedBy = server
    ? employees.filter((employee) =>
        employee.mcpServers.some(
          (item) => item.enabled && item.assetId === server.id,
        ),
      )
    : [];

  /** 前端只做 JSON 语法提示，字段合法性由主进程保存时校验 */
  const definitionError = useMemo(() => {
    if (!definition.trim()) return t("mcp.definitionEmpty");
    try {
      const parsed = JSON.parse(definition);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return t("mcp.definitionObject");
      }
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : t("mcp.jsonParseFailed");
    }
  }, [definition, t]);

  /** 服务名规则与主进程保持一致：保存前就地提示，不等提交后才报错 */
  const nameError = useMemo(() => {
    const trimmed = name.trim();
    if (!trimmed) return t("mcp.nameEmpty");
    if (!/^[A-Za-z0-9._-]+$/.test(trimmed)) {
      return t("mcp.nameInvalid");
    }
    return null;
  }, [name, t]);

  // 与技能页一致：没有改动时保存按钮保持禁用
  const dirty = name !== initialName || definition !== initialDefinition;
  const canSave =
    dirty && Boolean(name.trim()) && !nameError && !definitionError;

  /** 修改草稿后旧的测试结果不再对应当前配置，立即清掉 */
  const editName = (value: string) => {
    testTokenRef.current += 1;
    setTestResult(null);
    setName(value);
  };
  const editDefinition = (value: string) => {
    testTokenRef.current += 1;
    setTestResult(null);
    setDefinition(value);
  };

  const canTest = !nameError && !definitionError && !saving;

  const handleTest = async () => {
    if (testing || !canTest) return;
    const token = testTokenRef.current + 1;
    testTokenRef.current = token;
    setTesting(true);
    setTestResult(null);
    try {
      const result = await ipc.testMcpServer(name.trim(), definition);
      if (testTokenRef.current === token) setTestResult(result);
    } catch (err) {
      if (testTokenRef.current === token) {
        setTestResult({
          ok: false,
          error: toMessage(err),
          elapsedMs: 0,
        });
      }
    } finally {
      setTesting(false);
    }
  };

  // 切侧栏 / 关窗时走统一守卫
  useUnsavedGuard({
    id: `mcp-editor:${creating ? "new" : server?.id ?? "new"}`,
    label: t("mcp.unsavedLabel", {
      name: name.trim() || t("mcp.unnamed"),
    }),
    dirty,
  });

  const handleSave = async () => {
    if (saving || !canSave) return;
    setSaving(true);
    try {
      const result = await ipc.saveMcpDefinition(
        creating ? null : server?.id ?? null,
        name,
        definition,
      );
      if (!result.ok) {
        toast.error(result.error, 5000);
        return;
      }
      toast.success(creating ? t("mcp.created") : t("mcp.saved"));
      await onSaved();
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!server || saving) return;
    const confirmed = await confirmDialog({
      title: t("mcp.deleteTitle", { name: server.name }),
      message:
        usedBy.length > 0
          ? t("common.usedByDelete", { count: usedBy.length })
          : undefined,
      confirmLabel: t("common.delete"),
      tone: "danger",
    });
    if (!confirmed) return;

    try {
      const ok = await ipc.deleteMcpServer(server.id);
      if (!ok) {
        toast.error(t("mcp.deleteFailed"));
        return;
      }
      toast.success(t("mcp.deleted"));
      await onSaved();
    } catch (err) {
      toast.error(toMessage(err));
    }
  };

  const fileName = server ? dirName(server.path) : t("mcp.newServiceFile");
  const title = creating
    ? t("mcp.newServiceTitle")
    : server?.name ?? t("mcp.serviceTitle");

  /** 有未保存的定义 / 服务名时，丢弃前必须确认 */
  const confirmDiscard = (): Promise<boolean> =>
    confirmDiscardChanges(dirty, t("mcp.discardMessage"), t);

  /** 遮罩 / Esc / 关闭按钮 */
  const requestClose = async () => {
    // 保存请求在途时不允许关闭：否则失败提示会随抽屉卸载而丢失
    if (saving) return;
    if (await confirmDiscard()) onClose();
  };

  /*
   * 父组件切换抽屉对象时会换 key 重挂载本组件，草稿在本地、父组件看不见。
   * 这里把检查函数交出去，父组件在同一对象切换前先问一次。
   */
  useEffect(() => {
    onDirtyGuardChange?.(confirmDiscard);
    return () => onDirtyGuardChange?.(null);
  });

  return (
    <Drawer
      onClose={onClose}
      requestClose={requestClose}
      ariaLabel={title}
      width="lg"
    >
      {/* 头部 */}
      <DrawerHeader>
        <Server className="h-5 w-5 shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate ui-type-title text-text">{title}</span>
            {server && (
              <Pill toneClassName={MCP_TRANSPORT_CLASS[server.transport]}>
                {MCP_TRANSPORT_LABEL[server.transport]}
              </Pill>
            )}
          </div>
          <div className="truncate ui-type-note text-text-muted">{fileName}</div>
        </div>
        <DrawerCloseButton onClose={requestClose} />
      </DrawerHeader>

        <DrawerBody className="flex flex-col gap-4">
          {server && server.problems.length > 0 && (
            <div
              className={`shrink-0 rounded-lg border p-3 ${
                server.valid ? "border-border bg-surface-2" : "border-error/40 bg-error-bg"
              }`}
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${server.valid ? "text-warning" : "text-error"}`} />
                <ul className="space-y-0.5 ui-type-body text-text-secondary">
                  {server.problems.map((problem) => (
                    <li key={problem}>{problem}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* 元信息 */}
          {server && (
            <div className="grid shrink-0 grid-cols-2 gap-3 ui-type-note">
              <Meta
                label={t("mcp.meta.configFile")}
                value={server.path}
                mono
              />
              <Meta
                label={t("mcp.meta.updated")}
                value={formatAssetTime(server.updatedAt, locale)}
              />
              <Meta
                label={t("mcp.meta.usage")}
                value={
                  usedBy.length > 0
                    ? usedBy
                        .map((employee) => employee.name)
                        .join(t("common.joiner"))
                    : t("common.unassigned")
                }
              />
              <Meta
                label={t("mcp.meta.secrets")}
                value={
                  server.hasSecrets
                    ? t("mcp.meta.secretsLiteral")
                    : t("mcp.meta.secretsSafe")
                }
              />
            </div>
          )}

          {testResult && <McpTestResultPanel result={testResult} />}

          <div className="flex min-h-0 flex-1 flex-col">
            <EditorBar
              label={t("mcp.editorLabel")}
              saving={saving}
              disabled={!canSave}
              onSave={handleSave}
              saveLabel={creating ? t("mcp.create") : t("common.save")}
            />

            <div className="flex min-h-0 flex-1 flex-col gap-3">
                           <Field
                label={t("mcp.fieldName")}
                required
                hint={
                  nameError ? (
                    <span className="text-error">{nameError}</span>
                  ) : (
                    t("mcp.fieldNameHint")
                  )
                }
              >
                <TextInput
                  autoFocus={creating}
                  value={name}
                  aria-invalid={nameError ? true : undefined}
                  onChange={(event) => editName(event.target.value)}
                  placeholder={t("mcp.fieldNamePlaceholder")}
                />
              </Field>

              <Field
                className="flex min-h-0 flex-1 flex-col"
                label={`mcpServers["${name.trim() || "name"}"]`}
                hint={
                  definitionError ? (
                    <span className="text-error">{definitionError}</span>
                  ) : undefined
                }
              >
                <CodeTextarea
                  value={definition}
                  onChange={editDefinition}
                  ariaInvalid={Boolean(definitionError)}
                  placeholder={'{\n  "command": "npx",\n  "args": ["-y", "@modelcontextprotocol/server-filesystem", "."]\n}'}
                />
              </Field>
            </div>
          </div>
        </DrawerBody>

      {/* 底部 */}
      <DrawerFooter>
        <div>
          {server && (
            <Button
              size="sm"
              variant="dangerLink"
              onClick={handleDelete}
              disabled={saving}
              icon={<Trash2 className="h-4 w-4" />}
            >
              {t("mcp.deleteFromLibrary")}
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            icon={<Plug className="h-4 w-4" />}
            loading={testing}
            disabled={!canTest || testing}
            onClick={() => void handleTest()}
          >
            {testing ? t("mcp.testing") : t("mcp.testConnection")}
          </Button>
          {server && (
            <Button
              size="sm"
              icon={<FolderOpen className="h-4 w-4" />}
              onClick={async () => {
                const ok = await ipc.revealMcpServer(server.id);
                if (!ok) toast.error(t("mcp.openConfigFailed"));
              }}
            >
              {t("mcp.openConfig")}
            </Button>
          )}
        </div>
      </DrawerFooter>
    </Drawer>
  );
}

// ============================================================================
// 连接测试结果
// ============================================================================

/** 工具少时直接铺开；超过该数量折叠，避免一长串名字把结果面板撑爆 */
const INLINE_TOOL_LIMIT = 12;

function McpTestResultPanel({ result }: { result: McpTestResult }) {
  const t = useT();
  const [toolsOpen, setToolsOpen] = useState(false);
  const elapsed = `${(result.elapsedMs / 1000).toFixed(1)}`;
  const elapsedText =
    result.elapsedMs > 0 ? t("mcp.testElapsed", { seconds: elapsed }) : null;

  if (!result.ok) {
    return (
      <div className="flex shrink-0 items-start gap-2 rounded-lg border border-error/40 bg-error-bg p-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-error" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="ui-type-body text-error">
              {t("mcp.testFailed")}
            </span>
            {elapsedText && (
              <span className="ml-auto ui-type-note text-text-muted">
                {elapsedText}
              </span>
            )}
          </div>
          <pre className="mt-1 whitespace-pre-wrap break-words font-sans ui-type-note text-text-secondary">
            {result.error}
          </pre>
        </div>
      </div>
    );
  }

  const tools = result.tools ?? [];
  const total = result.toolCount ?? tools.length;
  const collapsible = tools.length > INLINE_TOOL_LIMIT;
  const showTools = !collapsible || toolsOpen;
  const truncated = total > tools.length;

  const metaItems: Array<{ label: string; value: string }> = [];
  if (result.serverName) {
    metaItems.push({ label: t("mcp.testMetaServer"), value: result.serverName });
  }
  if (result.serverVersion) {
    metaItems.push({
      label: t("mcp.testMetaVersion"),
      value: result.serverVersion,
    });
  }
  if (result.protocolVersion) {
    metaItems.push({
      label: t("mcp.testMetaProtocol"),
      value: result.protocolVersion,
    });
  }
  metaItems.push({
    label: t("mcp.testMetaTools"),
    value: t("mcp.testTools", { count: total }),
  });

  return (
    <div className="shrink-0 rounded-lg border border-success/30 bg-success/[0.04] p-3">
      <div className="flex items-center gap-2">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
        <span className="ui-type-body font-medium text-success">
          {t("mcp.testSuccess")}
        </span>
        {elapsedText && (
          <span className="ml-auto shrink-0 ui-type-note text-text-muted">
            {elapsedText}
          </span>
        )}
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2">
        {metaItems.map((item) => (
          <Meta key={item.label} label={item.label} value={item.value} />
        ))}
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-success/15 pt-1.5">
        <span className="ui-type-label text-text-muted">
          {t("mcp.testToolsSection")}
        </span>
        {collapsible && (
          <TextButton
            size="xs"
            tone="muted"
            onClick={() => setToolsOpen((open) => !open)}
            icon={
              toolsOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )
            }
          >
            {toolsOpen
              ? t("mcp.testHideTools")
              : t("mcp.testShowTools", { count: tools.length })}
          </TextButton>
        )}
      </div>

      {total === 0 ? (
        <p className="mt-1.5 ui-type-note text-text-muted">
          {t("mcp.testNoTools")}
        </p>
      ) : showTools ? (
        <div
          className={
            collapsible
              ? "mt-1.5 max-h-52 overflow-y-auto rounded-md border border-border/60 bg-surface-2/60 p-2"
              : "mt-1.5"
          }
        >
          <ul className="flex flex-wrap gap-1.5">
            {tools.map((name) => (
              <li
                key={name}
                title={name}
                className="max-w-full truncate rounded-md border border-border bg-surface-2 px-1.5 py-0.5 ui-type-code-sm text-text-secondary"
              >
                {name}
              </li>
            ))}
          </ul>
          {truncated && (
            <p className="mt-1.5 ui-type-note text-text-muted">
              {t("mcp.testToolsTruncated", { count: tools.length })}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

// ============================================================================
// 导入
// ============================================================================

function ImportMcpModal({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: () => Promise<void>;
}) {
  const t = useT();
  const [json, setJson] = useState("");
  const [importing, setImporting] = useState<"paste" | "file" | null>(null);

  /** 粘贴内容的本地 JSON 校验：语法错误即时提示，不用等到提交后才报错 */
  const jsonError = useMemo(() => {
    const text = json.trim();
    if (!text) return null;
    try {
      const parsed: unknown = JSON.parse(text);
      if (parsed === null || typeof parsed !== "object") {
        return t("mcp.importTopLevel");
      }
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : t("mcp.importSyntax");
    }
  }, [json, t]);

  const applyResult = async (result: Awaited<ReturnType<typeof ipc.importMcpServers>>) => {
    if (!result.ok) {
      toast.error(result.error ?? t("common.importFailed"), 5000);
      return;
    }
    if (result.imported.length === 0) return;
    toast.success(t("mcp.imported", { count: result.imported.length }));
    if (result.error) toast.error(result.error, 5000);
    setJson("");
    await onImported();
  };

  const handlePaste = async () => {
    if (!json.trim() || importing) return;
    setImporting("paste");
    try {
      await applyResult(await ipc.importMcpServers(json));
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setImporting(null);
    }
  };

  const handleFile = async () => {
    if (importing) return;
    setImporting("file");
    try {
      await applyResult(await ipc.importMcpFile());
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setImporting(null);
    }
  };

  /** 遮罩 / Esc / 关闭：已粘贴内容或正在导入时先处理，避免误触丢失 */
  const requestClose = async () => {
    if (importing) return;
    if (!json.trim()) {
      onClose();
      return;
    }
    if (await confirmDiscardChanges(true, t("mcp.discardMessage"), t)) {
      onClose();
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      requestClose={requestClose}
      title={t("mcp.importTitle")}
      width="lg"
      description={t("mcp.importDescription")}
    >
      <Field
        label={t("mcp.jsonAria")}
        hint={
          jsonError ? (
            <span className="text-error">{t("mcp.jsonInvalid", { error: jsonError })}</span>
          ) : undefined
        }
      >
        <CodeTextarea
          value={json}
          onChange={setJson}
          ariaInvalid={Boolean(jsonError)}
          autoFocus
          rows={10}
          minHeightClass="min-h-[200px]"
          className="resize-y"
          placeholder={'{\n  "mcpServers": {\n    "filesystem": {\n      "command": "npx",\n      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/path/to/project"]\n    }\n  }\n}'}
        />
      </Field>

      <DialogActions className="justify-between">
        <Button
          onClick={handleFile}
          disabled={importing !== null}
          loading={importing === "file"}
          icon={<FolderOpen className="h-4 w-4" />}
        >
          {t("mcp.importFromFile")}
        </Button>
        <Button
          variant="primary"
          onClick={handlePaste}
          disabled={
            !json.trim() || Boolean(jsonError) || importing !== null
          }
          loading={importing === "paste"}
          icon={<Upload className="h-4 w-4" />}
        >
          {t("mcp.importPasted")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ============================================================================
// 小件
// ============================================================================

function EmptyMcp({
  onImport,
  onCreate,
}: {
  onImport?: () => void;
  onCreate?: () => void;
}) {
  const t = useT();
  return (
    <EmptyState
      icon={<Server />}
      title={t("mcp.emptyTitle")}
      description={t("mcp.emptyDesc")}
      action={
        (onImport || onCreate) && (
          <div className="flex items-center gap-2">
            {onImport && (
              <Button
                size="sm"
                onClick={onImport}
                icon={<Upload className="h-4 w-4" />}
              >
                {t("mcp.import")}
              </Button>
            )}
            {onCreate && (
              <Button
                size="sm"
                variant="primary"
                onClick={onCreate}
                icon={<Plus className="h-4 w-4" />}
              >
                {t("mcp.new")}
              </Button>
            )}
          </div>
        )
      }
    />
  );
}
