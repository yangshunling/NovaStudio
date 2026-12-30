/**
 * 错误边界
 *
 * 渲染进程任一组件抛错时兜底展示，避免整屏白屏（数据仍安全地留在主进程）。
 * 提供「重试」与「重新加载」两个出口。
 */

import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "./Button";
import { t } from "../../i18n";
import { ipc } from "../../lib/ipc";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[nova] 界面渲染异常：", error, info.componentStack);
    void ipc
      .logRendererError(
        `ErrorBoundary: ${error.message}`,
        `${error.stack ?? ""}\n${info.componentStack ?? ""}`,
      )
      .catch(() => {});
  }

  private handleReset = (): void => {
    this.setState({ error: null });
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-bg px-8 text-text">
        <h1 className="ui-type-title">{t("shell.errorBoundary.title")}</h1>
        <p className="max-w-lg text-center ui-type-note text-text-muted">
          {t("shell.errorBoundary.description")}
        </p>
        <pre className="max-h-40 max-w-2xl overflow-auto rounded-md border border-error bg-error-bg px-4 py-3 ui-type-code text-error">
          {error.message}
        </pre>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={this.handleReset}>
            {t("common.retry")}
          </Button>
          <Button variant="primary" size="sm" onClick={this.handleReload}>
            {t("empty.reload")}
          </Button>
        </div>
      </div>
    );
  }
}
