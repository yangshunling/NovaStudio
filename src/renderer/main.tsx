/**
 * 渲染进程入口
 */

import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { installUnsavedGuardBridge } from "./lib/unsaved-guard";
import "./styles/index.css";

// 关窗 / 退出前的未保存询问：渲染层只负责应答，决定权在主进程
installUnsavedGuardBridge();

// 皮肤与界面字号在 useTheme 模块加载时已按启动缓存写入 <html>，
// 这里不再硬编码任何主题 id，也不再与注册表里的默认皮肤重复定义。

const container = document.getElementById("root");
if (!container) {
  document.body.textContent = "NovaStudio 无法启动：缺少页面根节点。";
} else {
  /*
   * ErrorBoundary 必须包在 App 外面：App 自身的 hook / effect 抛错、
   * 页面级 Suspense 加载失败等都要能落到错误页，而不是整棵树卸载后黑屏。
   */
  createRoot(container).render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>,
  );
}
