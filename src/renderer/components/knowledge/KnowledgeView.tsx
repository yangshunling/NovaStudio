/**
 * 知识库页面
 *
 * 两栏结构（与工作流一致）：
 * - 左：知识库列表，新建 / 重命名 / 删除
 * - 右：当前知识库的文件与子文件夹，上传文件 / 文件夹、建文件夹、全文检索
 *   文本类文件可在 Nova 内预览编辑并进入索引，其余格式仅存储 / 系统程序打开
 *
 * 知识库目录是唯一事实来源；页面只做索引与文件操作。
 * 数字员工在「知识库」标签页里勾选引用，工作流运行时注入给 Agent。
 */

import { useCallback, useEffect, useMemo, useRef, useState, } from "react";
import {
  MENU_WIDTH, MenuItem, MenuPanel, MenuSeparator, } from "../ui/Menu";
import { SortMenuItems } from "../ui/SortMenuItems";
import {
  ChevronRight, ExternalLink, FileText, Folder, FolderOpen, FolderPlus, FolderUp, GripVertical, Library, Pencil, Search, Trash2, Upload, Users } from "lucide-react";
import { ipc } from "../../lib/ipc";
import { formatBytes, isSameText, normalizeNewlines, toMessage } from "../../lib/utils";
import { useContextMenu } from "../../hooks/useContextMenu";
import { moveKey, useListReorder } from "../../hooks/useListReorder";
import { useFilteredList } from "../../hooks/useFilteredList";
import {
  useAssetCatalog,
  useKnowledgeBasesStore,
} from "../../stores/assets";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import { useUnsavedGuard } from "../../lib/unsaved-guard";
import { countUsage } from "../../stores/employees";
import { useEmployeesCatalog } from "../../hooks/useEmployeesCatalog";
import { formatAssetTime } from "../asset/AssetUi";
import { CodeTextarea, EditorBar } from "../asset/EditorUi";
import { Field, TextArea, TextInput } from "../ui/Field";
import { Page, PageBody, PageHeader, PageToolbar } from "../ui/Page";
import { IconButton } from "../ui/IconButton";
import { RefreshButton } from "../ui/RefreshButton";
import { SearchInput } from "../ui/SearchInput";
import { ListItem, ListPane } from "../ui/ListPane";
import {
  EmptyBlock,
  EmptyState,
  ErrorState,
  FilterEmpty,
  LoadingState,
} from "../ui/EmptyState";
import {
  Skeleton,
  SkeletonHeader,
  SkeletonList,
} from "../ui/Skeleton";
import { FileTypeIcon } from "../ui/FileTypeIcon";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Button } from "../ui/Button";
import {
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerHeader,
} from "../ui/Drawer";
import { isTextFile } from "@shared/file-kinds";
import type {
  KnowledgeBaseAsset,
  KnowledgeDocument,
  KnowledgeSearchResult,
  KnowledgeUploadResult,
} from "@shared/types";
import { errorMessage } from "@shared/error";
import { Spinner } from "../ui/Spinner";

// ============================================================================
// 工具
// ============================================================================

/** 右键菜单尺寸：打开目录 / 重命名 / 排序三项 / 删除 */
const KB_MENU_HEIGHT = 240;

type UploadKind = "files" | "folders";

// ============================================================================
// 页面
// ============================================================================

export function KnowledgeView() {
  const { employees } = useEmployeesCatalog();
  // 知识库目录在启动时已扫描过一次，切换页面直接读缓存
  const { items: bases, loading, error, reload, setItems: setBases } =
    useAssetCatalog(useKnowledgeBasesStore);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [subPath, setSubPath] = useState("");
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [version, setVersion] = useState(0);
  /** 文档表可能很多，先展示 50 条，按需加载更多 */
  const [visibleDocCount, setVisibleDocCount] = useState(50);
  const visibleDocuments = documents.slice(0, visibleDocCount);

  const [query, setQuery] = useState("");
  /** 左侧知识库列表搜索（与右侧文档全文检索 query 相互独立） */
  const [baseQuery, setBaseQuery] = useState("");
  const [scopeAll, setScopeAll] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<KnowledgeSearchResult | null>(
    null,
  );
  /** 全文检索失败原因：失败时不展示旧结果，改为错误态 + 重试 */
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchTick, setSearchTick] = useState(0);

  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  /** null = 空闲；否则记录正在上传的是文件还是文件夹，用于按钮 loading */
  const [uploading, setUploading] = useState<UploadKind | null>(null);
  const [preview, setPreview] = useState<{
    kbId: string;
    relativePath: string;
  } | null>(null);

  /**
   * 预览抽屉的丢弃检查。
   *
   * 切换文档会直接替换 preview 并重载草稿；抽屉内部的 requestClose
   * 只覆盖关闭，覆盖不到「换一篇」，所以由父组件在切换前问一次。
   */
  const previewGuard = useRef<(() => Promise<boolean>) | null>(null);

  const openPreview = async (next: { kbId: string; relativePath: string }) => {
    const changed =
      !preview ||
      preview.kbId !== next.kbId ||
      preview.relativePath !== next.relativePath;
    if (changed && previewGuard.current) {
      if (!(await previewGuard.current())) return;
    }
    setPreview(next);
  };

  /** 知识库右键菜单：同一时间只开一个 */
  const {
    menu: contextMenu,
    closing: contextMenuClosing,
    openAt: openContextMenu,
    close: closeContextMenu,
    ref: contextMenuRef,
  } = useContextMenu<KnowledgeBaseAsset>(MENU_WIDTH, KB_MENU_HEIGHT);

  // 列表变化后校正选中项：被删则回退到第一个；新建后通过 setSelectedId 选中
  useEffect(() => {
    if (!selectedId && bases.length > 0) {
      setSelectedId(bases[0].id);
      return;
    }
    if (selectedId && !bases.some((asset) => asset.id === selectedId)) {
      // 选中项被外部删除后回退到第一个知识库：必须同时清空目录与检索状态，
      // 否则新库会接着查询旧库的 subPath，看起来像是空目录 / 错误目录
      setSelectedId(bases[0]?.id ?? null);
      setSubPath("");
      setQuery("");
      setSearchResult(null);
    }
  }, [bases, selectedId]);

  // 文档列表：切换知识库 / 目录 / 版本号时重新拉取
  useEffect(() => {
    if (!selectedId) {
      setDocuments([]);
      setSelectedPaths(new Set());
      return;
    }

    let cancelled = false;
    setDocsLoading(true);
    setDocsError(null);
    ipc
      .listKnowledgeDocuments(selectedId, subPath || undefined)
      .then((list) => {
        if (cancelled) return;
        setDocuments(list);
        setSelectedPaths(new Set());
      })
      .catch((err) => {
        if (!cancelled) setDocsError(toMessage(err));
      })
      .finally(() => {
        if (!cancelled) setDocsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId, subPath, version]);

  useEffect(() => {
    setVisibleDocCount(50);
  }, [selectedId, subPath, version]);

  // 全文检索：防抖 250ms；查询为空时回到文档列表
  useEffect(() => {
    const keyword = query.trim();
    if (!keyword) {
      setSearchResult(null);
      setSearchError(null);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    // 立即清掉上一次结果与错误：新关键词防抖 / 请求期间不展示旧命中，
    // 避免用户把旧结果当成新查询的结果点开
    setSearchResult(null);
    setSearchError(null);
    const timer = setTimeout(async () => {
      try {
        const result = await ipc.searchKnowledge(
          keyword,
          scopeAll ? undefined : (selectedId ?? undefined),
        );
        if (!cancelled) setSearchResult(result);
      } catch (err) {
        if (!cancelled) {
          // 失败时清空旧结果并由结果区展示错误态；重试通过 searchTick 重新触发
          setSearchResult(null);
          setSearchError(toMessage(err));
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, scopeAll, selectedId, searchTick]);

  const selected = bases.find((asset) => asset.id === selectedId) ?? null;
  const searchingNow = query.trim().length > 0;
  const filteredBases = useFilteredList(bases, baseQuery, (asset) => [
    asset.name,
    asset.description,
  ]);
  const searchingBases = baseQuery.trim().length > 0;

  /** 乐观应用新顺序并持久化到 .order.json；失败回滚 */
  const reorderBases = async (ids: string[]) => {
    const prev = bases;
    const byId = new Map(prev.map((asset) => [asset.id, asset]));
    const next = ids
      .map((id) => byId.get(id))
      .filter((asset): asset is KnowledgeBaseAsset => Boolean(asset));
    if (next.length !== prev.length) return;

    setBases(next);
    try {
      const ok = await ipc.reorderKnowledgeBases(ids);
      if (!ok) throw new Error("保存知识库排序失败");
    } catch (err) {
      setBases(prev);
      toast.error(toMessage(err), 5000);
    }
  };

  const { draggingKey, dropTarget, dragProps } = useListReorder({
    keys: bases.map((asset) => asset.id),
    onReorder: reorderBases,
  });

  /** 右键菜单排序：置顶 / 上移一格 / 下移一格 */
  const moveBase = async (
    asset: KnowledgeBaseAsset,
    target: "top" | "up" | "down",
  ) => {
    const next = moveKey(
      bases.map((item) => item.id),
      asset.id,
      target,
    );
    if (next) await reorderBases(next);
  };

  const contextMenuIndex = contextMenu
    ? bases.findIndex((asset) => asset.id === contextMenu.value.id)
    : -1;

  const usageCount = useMemo(
    () => countUsage(employees, (employee) => employee.knowledgeBases),
    [employees],
  );

  const crumbs = subPath ? subPath.split("/") : [];
  const allSelected =
    documents.length > 0 &&
    documents.every((document) => selectedPaths.has(document.relativePath));

  const refresh = useCallback(async () => {
    reload();
    setVersion((current) => current + 1);
  }, [reload]);

  const selectBase = (id: string) => {
    setSelectedId(id);
    setSubPath("");
    setQuery("");
    setSearchResult(null);
  };

  /** 打开右键菜单，并顺带选中被右键的知识库 */
  const openBaseMenu = (
    asset: KnowledgeBaseAsset,
    event: React.MouseEvent,
  ) => {
    selectBase(asset.id);
    openContextMenu(asset, event);
  };

  /** 文件与文件夹上传共用：结果提示、刷新、loading 完全一致 */
  const runUpload = async (
    kind: UploadKind,
    upload: (id: string, parentPath: string) => Promise<KnowledgeUploadResult>,
  ) => {
    if (!selected || uploading) return;
    setUploading(kind);
    try {
      const result = await upload(selected.id, subPath);
      if (result.uploaded.length > 0) {
        toast.success(`已上传 ${result.uploaded.length} 个文件`);
      }
      if (!result.ok && result.error) {
        toast.error(result.error, 5000);
      } else if (result.warnings.length > 0) {
        toast.info(result.warnings.join("；"), 6000);
      }
      // 空文件夹也会创建目录，ok 即刷新
      if (result.ok) await refresh();
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setUploading(null);
    }
  };

  const handleUpload = () =>
    runUpload("files", ipc.uploadKnowledgeDocuments);
  const handleUploadFolder = () =>
    runUpload("folders", ipc.uploadKnowledgeFolder);

  const handleDeleteDocuments = async (paths: string[]) => {
    if (!selected || paths.length === 0) return;
    const label =
      paths.length === 1 ? `「${paths[0]}」` : `选中的 ${paths.length} 项`;
    const confirmed = await confirmDialog({
      title: `删除${label}？`,
      message: "文档会从知识库目录中永久删除，此操作不可恢复。",
      confirmLabel: "删除",
      tone: "danger",
    });
    if (!confirmed) return;

    try {
      const ok = await ipc.deleteKnowledgeDocuments(selected.id, paths);
      if (!ok) {
        toast.error("部分条目删除失败，请重试");
      } else {
        toast.success(paths.length === 1 ? "已删除" : `已删除 ${paths.length} 项`);
      }
      setSelectedPaths(new Set());
      await refresh();
    } catch (err) {
      toast.error(toMessage(err));
    }
  };

  const handleDeleteBase = async (asset: KnowledgeBaseAsset) => {
    const users = usageCount.get(asset.id) ?? 0;
    const confirmed = await confirmDialog({
      title: `删除知识库「${asset.name}」？`,
      message: [
        `将删除其中全部 ${asset.documentCount} 个文件（${formatBytes(asset.totalBytes)}）。`,
        users > 0
          ? `有 ${users} 位数字员工正在引用它，删除后这些引用会显示为「已失效」。`
          : "",
        "此操作不可恢复。",
      ]
        .filter(Boolean)
        .join("\n"),
      confirmLabel: "删除",
      tone: "danger",
    });
    if (!confirmed) return;

    try {
      const ok = await ipc.deleteKnowledgeBase(asset.id);
      if (!ok) {
        toast.error("删除失败，知识库可能已不存在");
        return;
      }
      toast.success("知识库已删除");
      setSubPath("");
      setQuery("");
      reload();
      setVersion((current) => current + 1);
    } catch (err) {
      toast.error(toMessage(err));
    }
  };

  const openFolder = async (asset: KnowledgeBaseAsset) => {
    closeContextMenu();
    const ok = await ipc.revealKnowledgeBase(asset.id);
    if (!ok) toast.error("无法打开知识库目录");
  };

  return (
    <Page>
        {loading && bases.length === 0 ? (
          /* 骨架屏与真实布局同构：左侧知识库列表 + 右侧文档区，数据到达时只换内容 */
          <div className="ui-skeleton-delay flex min-h-0 flex-1">
            <ListPane title="知识库" hue="blue">
              <SkeletonList rows={6} label="正在扫描知识库" />
            </ListPane>
            <div className="flex min-w-0 flex-1 flex-col">
              <SkeletonHeader />
              <div className="min-h-0 flex-1 p-section">
                <Skeleton className="h-full min-h-40 w-full rounded-xl" />
              </div>
            </div>
          </div>
        ) : error && bases.length === 0 ? (
          <ErrorState message={error} onRetry={reload} />
        ) : bases.length === 0 ? (
          <EmptyKnowledge onCreate={() => setCreateOpen(true)} />
        ) : (
          <div className="flex min-h-0 flex-1">
            {/* 左：知识库列表 */}
            <ListPane
              title="知识库"
              hue="blue"
              count={bases.length}
              action={
                <IconButton
                  icon={<FolderPlus className="h-4 w-4" />}
                  label="新建知识库"
                  tone="muted"
                  onClick={() => setCreateOpen(true)}
                />
              }
            >
              <div className="px-1 pb-2">
                <SearchInput
                  size="sm"
                  widthClass="w-full"
                  value={baseQuery}
                  onChange={setBaseQuery}
                  placeholder="搜索知识库名称 / 简介"
                />
              </div>
              {filteredBases.length === 0 ? (
                <FilterEmpty
                  title={`没有匹配「${baseQuery.trim()}」的知识库`}
                  onClear={() => setBaseQuery("")}
                />
              ) : (
                filteredBases.map((asset) => (
                  <ListItem
                    key={asset.id}
                    active={asset.id === selectedId}
                    icon={<Library className="h-4 w-4" />}
                    title={asset.name}
                    subtitle={asset.description || "暂无简介"}
                    onClick={() => selectBase(asset.id)}
                    onContextMenu={(event) => openBaseMenu(asset, event)}
                    {...(searchingBases ? {} : dragProps(asset.id))}
                    dragging={!searchingBases && draggingKey === asset.id}
                    dropPosition={
                      !searchingBases && dropTarget?.key === asset.id
                        ? dropTarget.position
                        : null
                    }
                    trailing={
                      searchingBases ? undefined : (
                        <GripVertical
                          aria-hidden
                          className="pointer-events-none h-3.5 w-3.5 shrink-0 text-text-muted opacity-0 transition-opacity group-hover:opacity-60"
                        />
                      )
                    }
                  />
                ))
              )}
            </ListPane>

            {/* 右：当前知识库 */}
            <div className="flex min-w-0 flex-1 flex-col">
              <PageHeader
                title={selected?.name ?? "知识库"}
                hue="blue"
                icon={<Library className="h-4 w-4" />}
                subtitle={selected?.path}
                badge={
                  selected ? (
                    <>
                      <span className="shrink-0 ui-type-sub tabular-nums text-text-muted">
                        {selected.documentCount} 个 ·{" "}
                        {formatBytes(selected.totalBytes)}
                      </span>
                      {(usageCount.get(selected.id) ?? 0) > 0 && (
                        <span
                          title="启用该知识库的数字员工数"
                          className="flex shrink-0 items-center gap-1 ui-type-sub text-success"
                        >
                          <Users className="h-3 w-3" />
                          {usageCount.get(selected.id)} 位员工
                        </span>
                      )}
                    </>
                  ) : undefined
                }
                actions={
                  <>
                    <Button
                      onClick={() => setFolderOpen(true)}
                      disabled={!selected}
                      icon={<FolderPlus className="h-4 w-4" />}
                    >
                      新建文件夹
                    </Button>
                    <Button
                      onClick={handleUploadFolder}
                      disabled={!selected || uploading !== null}
                      icon={
                        uploading === "folders" ? (
                          <Spinner className="h-4 w-4" />
                        ) : (
                          <FolderUp className="h-4 w-4" />
                        )
                      }
                    >
                      上传文件夹
                    </Button>
                    <Button
                      variant="primary"
                      onClick={handleUpload}
                      disabled={!selected || uploading !== null}
                      icon={
                        uploading === "files" ? (
                          <Spinner className="h-4 w-4" />
                        ) : (
                          <Upload className="h-4 w-4" />
                        )
                      }
                    >
                      上传文件
                    </Button>
                  </>
                }
              />

              {/* 面包屑 + 检索 */}
              <PageToolbar>
                <div className="flex min-w-0 flex-1 items-center gap-1 ui-type-note text-text-muted">
                  <button
                    type="button"
                    onClick={() => setSubPath("")}
                    className={`truncate rounded-sm px-1.5 py-0.5 transition-colors hover:bg-surface-hover hover:text-text ${
                      crumbs.length === 0 ? "text-text" : ""
                    }`}
                  >
                    {selected?.name ?? "全部文档"}
                  </button>
                  {crumbs.map((crumb, index) => {
                    const path = crumbs.slice(0, index + 1).join("/");
                    const active = index === crumbs.length - 1;
                    return (
                      <span key={path} className="flex min-w-0 items-center gap-1">
                        <ChevronRight className="h-3 w-3 shrink-0 opacity-60" />
                        <button
                          type="button"
                          onClick={() => setSubPath(path)}
                          className={`truncate rounded-sm px-1.5 py-0.5 transition-colors hover:bg-surface-hover hover:text-text ${
                            active ? "text-text" : ""
                          }`}
                        >
                          {crumb}
                        </button>
                      </span>
                    );
                  })}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setScopeAll((value) => !value)}
                    title={
                      scopeAll
                        ? "当前检索全部知识库，点击切换为仅当前知识库"
                        : "当前仅检索当前知识库，点击切换为全部知识库"
                    }
                    className={`flex items-center gap-1 rounded-md border px-2 py-1 ui-type-sub transition-colors ${
                      scopeAll
                        ? "border-accent/30 bg-accent-soft font-medium text-accent"
                        : "border-border text-text-secondary hover:bg-surface-hover hover:text-text"
                    }`}
                  >
                    <Library className="h-3 w-3" />
                    {scopeAll ? "全部知识库" : "当前知识库"}
                  </button>

                  <SearchInput
                    value={query}
                    onChange={setQuery}
                    placeholder={
                      scopeAll ? "全文搜索全部知识库" : "全文搜索当前知识库"
                    }
                  />

                  <RefreshButton
                    loading={docsLoading}
                    label="刷新文档列表"
                    tone="muted"
                    onClick={() => void refresh()}
                  />
                </div>
              </PageToolbar>

              {/* 文档列表 / 检索结果 */}
              <PageBody>
                {searchingNow ? (
                  <SearchResults
                    searching={searching}
                    result={searchResult}
                    error={searchError}
                    onRetry={() => setSearchTick((tick) => tick + 1)}
                    query={query}
                    showKbName={scopeAll}
                    onOpen={(kbId, relativePath) =>
                      void openPreview({ kbId, relativePath })
                    }
                  />
                ) : docsLoading ? (
                  <LoadingState text="正在加载文档" className="h-60" />
                ) : docsError ? (
                  <ErrorState message={docsError} onRetry={refresh} />
                ) : documents.length === 0 ? (
                  <EmptyDocuments
                    onUpload={handleUpload}
                    onUploadFolder={handleUploadFolder}
                    uploading={uploading}
                  />
                ) : (
                  <div className="overflow-hidden rounded-xl border border-border bg-surface-2/40">
                    <div className="sticky top-0 z-10 grid grid-cols-[28px_minmax(0,1fr)_90px_130px_36px] items-center gap-3 border-b border-border bg-surface-2 px-3 py-2 ui-type-sub font-medium text-text-muted">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={() =>
                          setSelectedPaths(
                            allSelected
                              ? new Set()
                              : new Set(
                                  documents.map((document) => document.relativePath),
                                ),
                          )
                        }
                        title="全选"
                        className="h-3.5 w-3.5"
                        style={{ accentColor: "var(--c-accent)" }}
                      />
                      <span>名称</span>
                      <span className="text-right">大小</span>
                      <span className="text-right">更新时间</span>
                      <span />
                    </div>

                    {visibleDocuments.map((document) => {
                      const checked = selectedPaths.has(document.relativePath);
                      return (
                        <div
                          key={document.relativePath}
                          className={`ui-cv-row group grid grid-cols-[28px_minmax(0,1fr)_90px_130px_36px] items-center gap-3 border-b border-border/40 px-3.5 py-2.5 transition-colors last:border-b-0 ${
                            checked
                              ? "bg-selected"
                              : "hover:bg-surface-hover/50"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedPaths((current) => {
                                const next = new Set(current);
                                if (next.has(document.relativePath)) {
                                  next.delete(document.relativePath);
                                } else {
                                  next.add(document.relativePath);
                                }
                                return next;
                              })
                            }
                            title="选择"
                            className="h-3.5 w-3.5"
                            style={{ accentColor: "var(--c-accent)" }}
                          />

                          <button
                            type="button"
                            onClick={() => {
                              if (document.isDirectory) {
                                setSubPath(document.relativePath);
                                setQuery("");
                              } else if (selectedId) {
                                void openPreview({
                                  kbId: selectedId,
                                  relativePath: document.relativePath,
                                });
                              }
                            }}
                            className="flex min-w-0 items-center gap-2 text-left"
                          >
                            {document.isDirectory ? (
                              <Folder className="h-4 w-4 shrink-0 text-agent-amber" />
                            ) : (
                              <FileTypeIcon name={document.name} size={16} />
                            )}
                            <span className="truncate ui-type-body text-text">
                              {document.name}
                            </span>
                            {document.isDirectory && (
                              <ChevronRight className="h-3 w-3 shrink-0 text-text-muted" />
                            )}
                            {!document.isDirectory && !document.indexed && (
                              <span
                                title={
                                  isTextFile(document.name)
                                    ? "超过 8MB，未建立全文索引"
                                    : "非文本格式，不建立全文索引"
                                }
                                className="shrink-0 text-micro text-agent-amber"
                              >
                                未索引
                              </span>
                            )}
                          </button>

                          <span className="text-right ui-type-code text-text-muted">
                            {document.isDirectory ? "文件夹" : formatBytes(document.size)}
                          </span>
                          <span className="text-right ui-type-note text-text-muted">
                            {document.isDirectory
                              ? "—"
                              : formatAssetTime(document.updatedAt)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleDeleteDocuments([document.relativePath])
                            }
                            title="删除"
                            className="rounded-lg p-1.5 text-text-muted opacity-0 transition-colors hover:bg-error-bg hover:text-error focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                    {documents.length > visibleDocCount && (
                      <button
                        type="button"
                        onClick={() => setVisibleDocCount((value) => value + 50)}
                        className="w-full border-t border-border/40 py-2.5 ui-type-note text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
                      >
                        加载更多（剩余 {documents.length - visibleDocCount}）
                      </button>
                    )}
                  </div>
                )}
              </PageBody>

              {/* 批量操作条 */}
              {selectedPaths.size > 0 && !searchingNow && (
                <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-surface-2/40 px-card py-2">
                  <span className="ui-type-note text-text-secondary">
                    已选 {selectedPaths.size} 项
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedPaths(new Set())}
                    >
                      取消选择
                    </Button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteDocuments([...selectedPaths])}
                      className="flex items-center gap-1.5 rounded-lg border border-error/25 bg-error-bg px-3 py-1.5 ui-type-label text-error transition-colors hover:bg-error/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      删除
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

      {/* 知识库右键菜单：与工作流的工作区菜单同一套交互 */}
      {contextMenu && (
        <MenuPanel
          x={contextMenu.x}
          y={contextMenu.y}
          menuRef={contextMenuRef}
          closing={contextMenuClosing}
        >
          <MenuItem
            icon={FolderOpen}
            label="打开知识库目录"
            onClick={() => void openFolder(contextMenu.value)}
          />
          <MenuItem
            icon={Pencil}
            label="重命名 / 编辑简介"
            onClick={() => {
              const asset = contextMenu.value;
              closeContextMenu();
              selectBase(asset.id);
              setEditOpen(true);
            }}
          />
          <MenuSeparator />
          <SortMenuItems
            index={contextMenuIndex}
            count={bases.length}
            onMove={(target) => {
              const asset = contextMenu.value;
              closeContextMenu();
              void moveBase(asset, target);
            }}
          />
          <MenuSeparator />
          <MenuItem
            icon={Trash2}
            label="删除知识库"
            danger
            onClick={() => {
              const asset = contextMenu.value;
              closeContextMenu();
              void handleDeleteBase(asset);
            }}
          />
        </MenuPanel>
      )}

      <KnowledgeFormModal
        key={createOpen ? "create-open" : "create-closed"}
        open={createOpen}
        mode="create"
        onClose={() => setCreateOpen(false)}
        onSaved={async (asset) => {
          setCreateOpen(false);
          setSelectedId(asset.id);
          setSubPath("");
          reload();
          setVersion((current) => current + 1);
        }}
      />

      <KnowledgeFormModal
        key={selected ? `edit-${selected.id}` : "edit-none"}
        open={editOpen}
        mode="edit"
        asset={selected}
        onClose={() => setEditOpen(false)}
        onSaved={async () => {
          setEditOpen(false);
          await refresh();
        }}
      />

      <FolderFormModal
        open={folderOpen}
        parentLabel={subPath || (selected?.name ?? "")}
        onClose={() => setFolderOpen(false)}
        onCreated={async () => {
          setFolderOpen(false);
          await refresh();
        }}
        onSubmit={async (name) => {
          if (!selected) return "知识库不存在";
          const ok = await ipc.createKnowledgeFolder(
            selected.id,
            subPath,
            name,
          );
          if (!ok) return "创建失败：名称无效或文件夹已存在";
          toast.success(`文件夹「${name}」已创建`);
          return null;
        }}
      />

      {preview && (
        <KnowledgePreview
          kbId={preview.kbId}
          relativePath={preview.relativePath}
          onClose={() => setPreview(null)}
          onDirtyGuardChange={(guard) => {
            previewGuard.current = guard;
          }}
          onSaved={refresh}
        />
      )}
    </Page>
  );
}

// ============================================================================
// 检索结果
// ============================================================================

function SearchResults({
  searching,
  result,
  error,
  onRetry,
  query,
  showKbName,
  onOpen,
}: {
  searching: boolean;
  result: KnowledgeSearchResult | null;
  error?: string | null;
  onRetry?: () => void;
  query: string;
  showKbName: boolean;
  onOpen: (kbId: string, relativePath: string) => void;
}) {
  if (searching && !result) {
    return <LoadingState text="正在检索" className="h-60" />;
  }

  if (error) {
    return (
      <ErrorState
        message={`检索失败：${error}`}
        onRetry={onRetry}
      />
    );
  }

  if (!result || result.hits.length === 0) {
    return (
      <EmptyState
        size="compact"
        hue="blue"
        icon={<Search />}
        title={`没有找到匹配「${query.trim()}」的内容`}
        description="只检索文本类文件的正文；二进制格式（PDF、Office、图片等）不建立全文索引。"
      />
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 px-1 pb-1 ui-type-note text-text-muted">
        <span>
          找到 {result.total} 条结果
          {result.total >= 50 ? "（最多显示 50 条）" : ""}
        </span>
        {result.degraded && (
          <span
            title="检索词过短，已使用逐字匹配"
            className="ui-type-sub text-agent-amber"
          >
            短词匹配
          </span>
        )}
      </div>

      {result.hits.map((hit) => (
        <button
          key={`${hit.kbId}:${hit.relativePath}`}
          type="button"
          onClick={() => onOpen(hit.kbId, hit.relativePath)}
          className="flex w-full items-start gap-3 rounded-xl border border-border bg-surface-2/40 p-3 text-left transition-colors hover:border-border-strong hover:bg-surface-2/40"
        >
          <FileTypeIcon name={hit.relativePath} size={20} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate ui-type-item font-medium text-text">
                {hit.relativePath.split("/").pop()}
              </span>
              {showKbName && (
                <span className="shrink-0 ui-type-sub text-accent">
                  {hit.kbName}
                </span>
              )}
              <span className="truncate ui-type-sub text-text-muted">
                {hit.relativePath}
              </span>
            </div>
            <p className="mt-1 line-clamp-2 ui-type-body text-text-secondary">
              <HighlightedSnippet text={hit.snippet} />
            </p>
          </div>
          <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-text-muted" />
        </button>
      ))}
    </div>
  );
}

/** 把主进程返回的 \u0001 / \u0002 标记渲染为高亮 */
function HighlightedSnippet({ text }: { text: string }) {
  const parts = text.split(/(\u0001|\u0002)/);
  let highlighted = false;

  return (
    <>
      {parts.map((part, index) => {
        if (part === "\u0001") {
          highlighted = true;
          return null;
        }
        if (part === "\u0002") {
          highlighted = false;
          return null;
        }
        return highlighted ? (
          <mark
            key={index}
            className="rounded-sm bg-accent-soft px-0.5 font-medium text-accent"
          >
            {part}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        );
      })}
    </>
  );
}

// ============================================================================
// 预览抽屉
// ============================================================================

function KnowledgePreview({
  kbId,
  relativePath,
  onClose,
  onDirtyGuardChange,
  onSaved,
}: {
  kbId: string;
  relativePath: string;
  onClose: () => void;
  /** 把「能否丢弃草稿」交给父组件：切换文档时父组件直接换 props */
  onDirtyGuardChange?: (guard: (() => Promise<boolean>) | null) => void;
  onSaved?: () => void;
}) {
  const [meta, setMeta] = useState<{ size: number; truncated: boolean } | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [savedContent, setSavedContent] = useState("");
  const [saving, setSaving] = useState(false);

  const name = relativePath.split("/").pop() ?? relativePath;
  // 二进制文件没有可读正文：不请求内容，只提示用系统程序打开
  const textual = isTextFile(name);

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
          setError("文档不存在或不是文本文件");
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
    label: `文档「${name}」`,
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
      toast.success(`${name} 已保存`);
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
      title: "放弃未保存的修改？",
      message: "当前文档内容尚未保存。",
      confirmLabel: "放弃修改",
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

  return (
    <Drawer
      onClose={onClose}
      requestClose={requestClose}
      ariaLabel={name}
      width="lg"
    >
      <DrawerHeader>
        <FileTypeIcon name={name} size={20} className="shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="truncate ui-type-title text-text">
            {name}
          </div>
          <div className="truncate ui-type-code-sm text-text-muted">
            {relativePath}
            {meta ? ` · ${formatBytes(meta.size)}` : ""}
          </div>
        </div>
        <Button
          size="sm"
          icon={<ExternalLink className="h-3.5 w-3.5" />}
          onClick={async () => {
            const ok = await ipc.openKnowledgeDocument(kbId, relativePath);
            if (!ok) toast.error("无法用系统程序打开该文档");
          }}
          title="用系统程序打开"
        >
          用系统程序打开
        </Button>
        <DrawerCloseButton onClose={requestClose} />
      </DrawerHeader>

      <DrawerBody className="flex flex-col">
        {loading ? (
          <LoadingState size="compact" text="正在读取文档" className="h-40" />
        ) : error ? (
          <ErrorState size="compact" title="读取失败" message={error} />
        ) : !textual ? (
          <div className="flex items-start gap-2 rounded-lg border border-border bg-surface-2/40 p-3 ui-type-body text-text-secondary">
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" />
            <div>
              这是非文本格式，无法在 Nova 内预览或编辑。请使用右上角「用系统程序打开」查看，
              Agent 运行时仍可直接读取该文件。
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {meta?.truncated && (
              <div className="mb-2 shrink-0 rounded-lg border border-border bg-surface-2/40 p-3 ui-type-note text-text-muted">
                文档超过 2MB，这里只展示前 2MB 内容，已禁止在 Nova 内保存；
                完整内容请用系统程序打开。
              </div>
            )}
            <EditorBar
              label="文档内容"
              saving={saving}
              disabled={!dirty || !!meta?.truncated}
              onSave={handleSave}
            />
            <CodeTextarea
              value={draft}
              onChange={setDraft}
              readOnly={meta?.truncated}
              minHeightClass="min-h-[420px]"
            />
          </div>
        )}
      </DrawerBody>
    </Drawer>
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
    label: mode === "create" ? "新建知识库" : "知识库编辑",
    dirty: dirty && !busy,
  });

  /** 遮罩 / Esc / 取消：有未保存修改时先确认 */
  const requestClose = async () => {
    if (busy) return;
    if (!dirty) {
      onClose();
      return;
    }
    const confirmed = await confirmDialog({
      title: "放弃未保存的修改？",
      message: "知识库信息尚未保存。",
      confirmLabel: "放弃修改",
      tone: "danger",
    });
    if (confirmed) onClose();
  };

  const handleSubmit = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result =
        mode === "create"
          ? await ipc.createKnowledgeBase(name, description)
          : asset
            ? await ipc.updateKnowledgeBase(asset.id, name, description)
            : { ok: false as const, error: "知识库不存在" };

      if (!result.ok) {
        setError(result.error);
        return;
      }

      toast.success(mode === "create" ? "知识库已创建" : "知识库已保存");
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
      title={mode === "create" ? "新建知识库" : "编辑知识库"}
      width="md"
      description={
        <>
          知识库会创建在{" "}
          <code className="font-mono">~/.novastudio/knowledge</code>{" "}
          下，可上传任意格式文件；文本类文件支持全文检索。
        </>
      }
    >
      <div className="space-y-3">
        <Field
          label="名称"
          required
          hint={
            mode === "create"
              ? "用于展示；目录名会保留中文并自动处理非法字符。"
              : "只修改展示名，目录路径保持不变，避免员工引用失效。"
          }
        >
          <TextInput
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void handleSubmit();
            }}
            placeholder="例如：产品手册"
          />
        </Field>

        <Field label="简介">
          <TextArea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
            placeholder="一句话说明这个知识库收录什么资料"
            className="resize-y"
          />
        </Field>
      </div>

      {error && (
        <p className="mt-3 rounded-lg border border-error/40 bg-error-bg p-2.5 ui-type-note text-error">
          {error}
        </p>
      )}

      <DialogActions>
        <Button onClick={() => void requestClose()}>取消</Button>
        <Button
          variant="primary"
          onClick={() => void handleSubmit()}
          disabled={!name.trim()}
          loading={busy}
        >
          {mode === "create" ? "创建" : "保存"}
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
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName("");
      setError(null);
    }
  }, [open]);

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
      title="新建文件夹"
      width="sm"
      description={`创建在「${parentLabel || "知识库根目录"}」下。`}
    >
      <TextInput
        autoFocus
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") void handleCreate();
        }}
        placeholder="例如：规范"
      />
      {error && <p className="mt-2 ui-type-note text-error">{error}</p>}

      <DialogActions>
        <Button onClick={onClose}>取消</Button>
        <Button
          variant="primary"
          onClick={() => void handleCreate()}
          disabled={!name.trim()}
          loading={busy}
        >
          创建
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ============================================================================
// 小件
// ============================================================================

function EmptyKnowledge({ onCreate }: { onCreate: () => void }) {
  return (
    <EmptyState
      hue="blue"
      icon={<Library />}
      title="建立第一个知识库"
      description="创建一个知识库，上传资料文件，然后在数字员工里勾选引用。工作流执行节点时，Agent 会把这些资料当作自己的能力。"
      action={
        <Button
          variant="primary"
          onClick={onCreate}
          icon={<FolderPlus className="h-4 w-4" />}
        >
          新建知识库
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
  return (
    <EmptyBlock
      icon={<FileText />}
      title="这个文件夹还没有文件"
      description="支持任意格式，单文件最大 100MB；也可以直接上传整个文件夹，目录结构会原样保留。文本类文件会建立全文索引，同名文件会自动加序号。"
      action={
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            loading={uploading === "folders"}
            disabled={uploading !== null}
            icon={<FolderUp className="h-4 w-4" />}
            onClick={onUploadFolder}
          >
            上传文件夹
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={uploading === "files"}
            disabled={uploading !== null}
            icon={<Upload className="h-4 w-4" />}
            onClick={onUpload}
          >
            上传文件
          </Button>
        </div>
      }
    />
  );
}
