import { lazy, Suspense } from "react";
import { Modal } from "../../ui/Modal";
import { WorkspacePanelContainer } from "../../workspaces/WorkspacePanelContainer";
import type { FileEntry, Project } from "@shared/types";
import { Spinner } from "../../ui/Spinner";
import { useT } from "../../../i18n";

/*
 * 文件预览会引入 Shiki / Office / PDF 等重资源，只有真正点开文件时才需要。
 * 懒加载后不进入工作流页的首屏依赖图。
 */
const FilePreview = lazy(() =>
  import("../../files/FilePreview").then((module) => ({
    default: module.FilePreview,
  })),
);

export function RunFilePane({
  workspaceProject,
  active,
  previewFile,
  onOpenFile,
  onClosePreview,
}: {
  workspaceProject: Project | null;
  active: boolean;
  previewFile: FileEntry | null;
  onOpenFile: (entry: FileEntry) => void;
  onClosePreview: () => void;
}) {
  const t = useT();

  return (
    <>
          {/*
            右：本次运行工作区的文件树。
            执行期间节点会不断改文件，文件树带 Git 状态标记（M / U / D…），
            节点结束与文件变化都会触发刷新。这里不给收起入口：执行过程中
            文件变化是必须可见的信息。窄窗口下改为覆盖层，
            避免三栏把节点详情压得过窄。
          */}
          <div className="flex shrink-0 max-[1400px]:absolute max-[1400px]:inset-y-0 max-[1400px]:right-0 max-[1400px]:z-40 max-[1400px]:shadow-[var(--c-shadow)]">
            <WorkspacePanelContainer
              project={workspaceProject}
              activePath={previewFile?.relativePath ?? null}
              allowReference={false}
              closable={false}
              liveRefresh={active}
              onOpenFile={onOpenFile}
            />
          </div>

        <Modal
          open={previewFile !== null}
          onClose={onClosePreview}
          widthClass="w-[min(1100px,94vw)]"
          className="h-[80vh]"
          ariaLabel={
            previewFile
              ? t("workflows.runView.previewAriaWithName", {
                  name: previewFile.name,
                })
              : t("workflows.runView.previewAria")
          }
        >
          {previewFile && workspaceProject && (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center">
                  <Spinner className="h-5 w-5" />
                </div>
              }
            >
              <FilePreview
                tab={{
                  kind: "file",
                  // 加 run-preview 前缀：避免与中心会话区的同名文件标签共用草稿 / 脏状态
                  id: `run-preview:${workspaceProject.id}:${previewFile.relativePath}`,
                  projectId: workspaceProject.id,
                  relativePath: previewFile.relativePath,
                  name: previewFile.name,
                }}
                onClose={onClosePreview}
              />
            </Suspense>
          )}
        </Modal>
    </>
  );
}
