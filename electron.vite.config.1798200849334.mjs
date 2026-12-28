// electron.vite.config.ts
import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { createReadStream, readdirSync, readFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, resolve, sep } from "path";

// src/shared/skin-default.ts
var DEFAULT_SKIN_ID = "nova-obsidian";
var SKIN_ID_ALIASES = {
  "classic-night": "nova-lapis",
  "nova-nocturne": "nova-lapis",
  "classic-day": "nova-porcelain",
  "nova-paper": "nova-porcelain"
};
var RETIRED_SKIN_IDS = Object.keys(SKIN_ID_ALIASES);
var DEFAULT_SKIN_APPEARANCE = "dark";
var DEFAULT_WINDOW_BACKGROUND = "#0b0e14";
var LIGHT_WINDOW_BACKGROUND = "#edeff4";

// electron.vite.config.ts
var __electron_vite_injected_dirname = "E:\\Project\\Personal\\NovaStudio";
function collectDarkSkinIds() {
  const skinsDir = resolve("src/renderer/skins");
  const ids = [];
  for (const entry of readdirSync(skinsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith("_")) continue;
    const manifest = resolve(skinsDir, entry.name, "index.ts");
    try {
      const text = readFileSync(manifest, "utf8");
      if (/appearance:\s*"dark"/.test(text)) ids.push(entry.name);
    } catch {
    }
  }
  return ids;
}
function injectDefaultSkin() {
  const replacements = {
    "%NOVA_DEFAULT_SKIN%": DEFAULT_SKIN_ID,
    "%NOVA_DEFAULT_APPEARANCE%": DEFAULT_SKIN_APPEARANCE,
    "%NOVA_DEFAULT_WINDOW_BACKGROUND%": DEFAULT_WINDOW_BACKGROUND,
    "%LIGHT_WINDOW_BACKGROUND%": LIGHT_WINDOW_BACKGROUND,
    "%NOVA_DARK_SKIN_IDS%": JSON.stringify(collectDarkSkinIds())
  };
  return {
    name: "nova-default-skin",
    transformIndexHtml(html) {
      return Object.entries(replacements).reduce(
        (out, [placeholder, value]) => out.replaceAll(placeholder, value),
        html
      );
    }
  };
}
var FILE_VIEWER_ASSET_MIME = {
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  wasm: "application/wasm",
  json: "application/json; charset=utf-8",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  png: "image/png",
  svg: "image/svg+xml"
};
function fileViewerAssets() {
  const standardRoot = resolve(
    __electron_vite_injected_dirname,
    "node_modules/@file-viewer/assets-standard/viewer"
  );
  const pptRoot = resolve(
    __electron_vite_injected_dirname,
    "node_modules/@file-viewer/assets-ppt/viewer"
  );
  const rootFor = (relativePath) => relativePath.startsWith("vendor/ppt/") ? pptRoot : standardRoot;
  return {
    name: "nova-file-viewer-assets",
    configureServer(server) {
      server.middlewares.use("/file-viewer", (request, response, next) => {
        if (!request.url) return next();
        let relativePath;
        try {
          relativePath = decodeURIComponent(request.url.split("?")[0] ?? "").replace(/^\/+/, "").replace(/\\/g, "/");
        } catch {
          response.statusCode = 400;
          response.end("Bad Request");
          return;
        }
        if (!relativePath) return next();
        const root = rootFor(relativePath);
        const fullPath = resolve(root, relativePath);
        if (fullPath !== root && !fullPath.startsWith(`${root}${sep}`)) {
          response.statusCode = 403;
          response.end("Forbidden");
          return;
        }
        void stat(fullPath).then((info) => {
          if (!info.isFile()) {
            response.statusCode = 404;
            response.end("Not Found");
            return;
          }
          const extension = extname(fullPath).slice(1).toLowerCase();
          response.setHeader(
            "content-type",
            FILE_VIEWER_ASSET_MIME[extension] ?? "application/octet-stream"
          );
          response.setHeader("content-length", String(info.size));
          response.setHeader("cache-control", "no-store");
          createReadStream(fullPath).pipe(response);
        }).catch(() => {
          response.statusCode = 404;
          response.end("Not Found");
        });
      });
    }
  };
}
var electron_vite_config_default = defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__electron_vite_injected_dirname, "src/main/index.ts")
        },
        output: {
          format: "es"
        }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__electron_vite_injected_dirname, "src/preload/index.ts")
        },
        output: {
          format: "cjs"
        }
      }
    }
  },
  renderer: {
    root: "src/renderer",
    resolve: {
      alias: {
        "@shared": resolve(__electron_vite_injected_dirname, "src/shared"),
        "@renderer": resolve(__electron_vite_injected_dirname, "src/renderer")
      }
    },
    plugins: [react(), tailwindcss(), injectDefaultSkin(), fileViewerAssets()],
    build: {
      /*
       * electron-vite 的 renderer 预设默认 minify:false，产物是 5.2MB、
       * 8.6 万行的未压缩 JS；首屏必须先解析执行完它，React 才能挂载。
       * 压缩后体积约降到三分之一，对冷启动是纯收益（CSS 同步压缩）。
       */
      minify: "esbuild",
      rollupOptions: {
        input: {
          index: resolve(__electron_vite_injected_dirname, "src/renderer/index.html"),
          /*
           * Office 查看器是独立的第二入口：它跑在主进程提供的回环 http 源里，
           * 不进主界面的 React 树，也不参与首屏加载。
           */
          viewer: resolve(__electron_vite_injected_dirname, "src/renderer/viewer/index.html")
        },
        output: {
          /*
           * 主包仍包含 React / assistant-ui / Markdown / Shiki，单文件过大。
           * 按依赖类别拆成可缓存的独立 chunk：首屏总字节基本不变，但
           * 解析粒度更小，后续版本升级也只需重新下载变化的 vendor 块。
           */
          manualChunks(id) {
            if (id.includes("vite/preload-helper") || id.includes("vite/modulepreload-polyfill") || id.includes("commonjsHelpers")) {
              return "vite-helpers";
            }
            if (!id.includes("node_modules")) return void 0;
            if (id.includes("@file-viewer/") || id.includes("/pdf-lib/") || id.includes("/dompurify/") || id.includes("/jszip/") || id.includes("/pako/") || id.includes("/e-virt-table/") || id.includes("/styled-exceljs/") || id.includes("/tinycolor2/") || id.includes("/utif/") || id.includes("/@xmldom/") || id.includes("/dingbat-to-unicode/") || id.includes("/@fontsource")) {
              return "file-viewer";
            }
            if (id.includes("@assistant-ui")) return "assistant-ui";
            if (id.includes("/react/") || id.includes("/react-dom/") || id.includes("scheduler")) {
              return "react";
            }
            if (id.includes("shiki") || id.includes("@shikijs")) {
              return "shiki";
            }
            if (id.includes("@xterm")) return "xterm";
            if (id.includes("lucide-react")) return "icons";
            if (id.includes("zustand")) return "state";
            return "vendor";
          }
        }
      }
    }
  }
});
export {
  electron_vite_config_default as default
};
