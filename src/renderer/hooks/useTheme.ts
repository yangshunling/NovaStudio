/**
 * 皮肤与界面字号（全局共享状态）
 *
 * 真值来源是主进程的设置（落在 SQLite）。localStorage 只作为**启动瞬间的缓存**：
 * 组件树首次渲染前先用缓存把皮肤贴上，避免等设置异步返回时闪一下默认皮肤；
 * 设置到达后以它为准并回写缓存。
 *
 * 主题是横切关注点，因此不做 prop 传递 —— 需要皮肤信息的组件直接调用
 * useTheme() / useSkin() 从 store 取值。
 */

import { create } from "zustand";
import { ipc } from "../lib/ipc";
import { DEFAULT_SETTINGS, type AppSettings } from "@shared/types";
import type { SkinVariant } from "@shared/contracts/skin";
import { SKIN_ID_ALIASES } from "@shared/skin-default";
import { defaultSkinId, getSkin, hasSkin, skins } from "../skins/registry";
import { fontFamilyCss, isSystemFontFamily } from "../skins/typography";
import { KEY_SKIN, readJson, writeJson } from "../storage";
import { errorMessage } from "@shared/error";
import { t } from "../i18n";
import { toast } from "../stores/toast";

/** 启动缓存键（只缓存皮肤与字号，真值仍在主进程设置里） */
const CACHE_KEY = KEY_SKIN;

interface SkinState {
  /** 当前皮肤 id */
  currentTheme: string;
  /** 界面基准字号（px）：整套 UI 的缩放基准 */
  fontSize: number;
  /** 聊天记录区域的独立字号（px） */
  chatFontSize: number;
  /** 界面字体 id；空字符串表示系统默认 */
  fontFamily: string;

  load: () => Promise<void>;
  setTheme: (id: string) => void;
  setFontSize: (px: number) => void;
  setChatFontSize: (px: number) => void;
  setFontFamily: (id: string) => void;
}

/** 换肤时临时挂在 <html> 上，关闭所有 transition（见 styles/index.css） */
const THEME_SWITCH_CLASS = "theme-switching";

/**
 * 把皮肤写到 <html data-theme>，CSS 变量据此生效。
 *
 * 同时把皮肤的明暗属性写进 color-scheme：滚动条、原生 <select> 下拉、
 * 输入框光标等浏览器内置控件会据此选择深/浅配色。否则深色皮肤下
 * 这些控件仍是系统浅色外观，与皮肤明显割裂。
 *
 * 换肤的一帧内关闭过渡：皮肤只是改 CSS 变量，带 transition-colors 的容器
 * （工具卡 / 思考卡等）会从旧配色渐变到新配色，而页面其他部分立即切换，
 * 看起来就像这些框慢半拍。强制样式解析后立刻恢复，过渡只留给真实交互。
 */
function applyTheme(skin: SkinVariant): void {
  const root = document.documentElement;
  root.classList.add(THEME_SWITCH_CLASS);
  root.setAttribute("data-theme", skin.id);
  if (skin.shape) root.setAttribute("data-shape", skin.shape);
  else root.removeAttribute("data-shape");
  root.style.colorScheme = skin.appearance;
  // 先让新配色在「禁用过渡」的状态下完成样式解析
  void root.offsetWidth;
  root.classList.remove(THEME_SWITCH_CLASS);
  // 原生标题栏 / 系统控件也跟随皮肤明暗（由主进程的 nativeTheme 驱动）
  // preload 暂不可用时不能抛到模块求值阶段，静默交给主进程的 preload-error 兜底
  void ipc.setWindowAppearance(skin.appearance).catch(() => {});
}

/**
 * 应用全局基准字号。
 * 用内联样式写在 <html> 上 —— 优先级高于皮肤的 [data-theme] 规则，
 * 因此用户的字号设置能覆盖皮肤声明的基准值，且整套字号量表随之等比缩放。
 */
function applyFontSize(px: number): void {
  document.documentElement.style.setProperty("--c-font-size", `${px}px`);
}

/**
 * 应用聊天记录区域字号。
 * 同样写在 <html> 上，但只被 .ui-chat-scale 子树消费（见 styles/index.css）：
 * 该子树会在自己身上重声明字号量表，从而与全局字号互不影响。
 */
function applyChatFontSize(px: number): void {
  document.documentElement.style.setProperty("--c-chat-font-size", `${px}px`);
}

/**
 * 应用界面字体。
 *
 * 与字号同理写在 <html> 内联样式上，优先级高于皮肤的 [data-theme]。
 * 系统默认清掉内联值，让皮肤自带的字体栈生效；代码/终端使用的
 * --c-font-mono 不受影响。
 *
 * 设置值有两种形态：老版本保存的内置预设 id（映射到 token），
 * 以及系统字体族名（直接加引号拼上系统默认栈兜底）。
 */
function applyFontFamily(value: string): void {
  const root = document.documentElement;
  if (isSystemFontFamily(value)) {
    root.style.removeProperty("--c-font-sans");
    return;
  }
  root.style.setProperty("--c-font-sans", fontFamilyCss(value));
}

function writeCache(
  theme: string,
  fontSize: number,
  chatFontSize: number,
  fontFamily: string,
): void {
  // localStorage 不可用时忽略：只是少了启动缓存（helper 内部已兜底）
  writeJson(CACHE_KEY, {
    theme,
    // 首帧引导用它判断明暗，避免依赖皮肤 id 是否包含 "night"
    appearance: getSkin(theme).appearance,
    fontSize,
    chatFontSize,
    fontFamily,
  });
}

/**
 * 把设置 / 缓存里的皮肤 id 归一为已注册的当前 id：
 * 先认当前 id，再查旧 id 迁移表，最后回退默认皮肤。
 */
function resolveSkinId(candidate: unknown): string {
  const raw = typeof candidate === "string" ? candidate.trim() : "";
  if (raw && hasSkin(raw)) return raw;
  const alias = raw ? SKIN_ID_ALIASES[raw] : undefined;
  return alias && hasSkin(alias) ? alias : defaultSkinId;
}

/** 读取启动缓存，非法值一律回退默认 */
function readCache(): {
  currentTheme: string;
  fontSize: number;
  chatFontSize: number;
  fontFamily: string;
} {
  const fallbackFontSize = DEFAULT_SETTINGS.fontSize;
  // 缓存损坏或类型不对时 readJson 回退 null → 走默认值
  const parsed = readJson<{
    theme?: unknown;
    fontSize?: unknown;
    chatFontSize?: unknown;
    fontFamily?: unknown;
  } | null>(CACHE_KEY, null);
  if (parsed && typeof parsed === "object") {
    const fontSize =
      typeof parsed.fontSize === "number" && parsed.fontSize > 0
        ? parsed.fontSize
        : fallbackFontSize;
    return {
      currentTheme: resolveSkinId(parsed.theme),
      fontSize,
      // 老缓存没有聊天字号：跟随全局，保证升级后观感不变
      chatFontSize:
        typeof parsed.chatFontSize === "number" && parsed.chatFontSize > 0
          ? parsed.chatFontSize
          : fontSize,
      // 老缓存没有字体设置：系统默认
      fontFamily:
        typeof parsed.fontFamily === "string" ? parsed.fontFamily : "",
    };
  }
  return {
    currentTheme: defaultSkinId,
    fontSize: fallbackFontSize,
    chatFontSize: DEFAULT_SETTINGS.chatFontSize,
    fontFamily: DEFAULT_SETTINGS.fontFamily,
  };
}

const cached = readCache();

const useThemeStore = create<SkinState>((set, get) => {
  const visualState = () => ({
    currentTheme: get().currentTheme,
    fontSize: get().fontSize,
    chatFontSize: get().chatFontSize,
    fontFamily: get().fontFamily,
  });
  const applyVisual = (value: ReturnType<typeof visualState>) => {
    applyTheme(getSkin(value.currentTheme));
    applyFontSize(value.fontSize);
    applyChatFontSize(value.chatFontSize);
    applyFontFamily(value.fontFamily);
    writeCache(
      value.currentTheme,
      value.fontSize,
      value.chatFontSize,
      value.fontFamily,
    );
  };
  /**
   * 乐观应用视觉设置并持久化；写主进程失败时回滚界面与缓存并提示。
   * 避免只吞掉 IPC 错误导致界面与设置库不一致。
   */
  const persistVisual = async (
    patch: Partial<
      Pick<AppSettings, "theme" | "fontSize" | "chatFontSize" | "fontFamily">
    >,
    next: Partial<
      Pick<SkinState, "currentTheme" | "fontSize" | "chatFontSize" | "fontFamily">
    >,
  ) => {
    const previous = visualState();
    set(next);
    applyVisual(visualState());
    try {
      await ipc.setSettings(patch);
    } catch (err) {
      set(previous);
      applyVisual(previous);
      toast.error(errorMessage(err) || t("chat.settings.saveFailed"));
    }
  };

  return {
  currentTheme: cached.currentTheme,
  fontSize: cached.fontSize,
  chatFontSize: cached.chatFontSize,
  fontFamily: cached.fontFamily,

  /** 从主进程设置同步（应用启动后调用一次），以设置里的值为准 */
  load: async () => {
    const settings = await ipc.getSettings();
    /*
     * 旧皮肤（classic-*）已移除，nova-nocturne / nova-paper 已更名：
     * 统一走 SKIN_ID_ALIASES 迁移到当前 id，避免每次启动都回退，
     * 也避免设置页一直显示一个不存在的主题。
     */
    const theme = resolveSkinId(settings.theme);
    if (settings.theme && settings.theme !== theme) {
      void ipc.setSettings({ theme }).catch(() => {});
    }
    const fontSize =
      settings.fontSize && settings.fontSize > 0
        ? settings.fontSize
        : DEFAULT_SETTINGS.fontSize;
    // 未单独设置过聊天字号（老用户升级）：跟随全局字号，观感不变
    const chatFontSize =
      settings.chatFontSize && settings.chatFontSize > 0
        ? settings.chatFontSize
        : fontSize;
    const fontFamily =
      typeof settings.fontFamily === "string"
        ? settings.fontFamily
        : DEFAULT_SETTINGS.fontFamily;

    set({
      currentTheme: theme,
      fontSize,
      chatFontSize,
      fontFamily,
    });
    applyTheme(getSkin(theme));
    applyFontSize(fontSize);
    applyChatFontSize(chatFontSize);
    applyFontFamily(fontFamily);
    writeCache(theme, fontSize, chatFontSize, fontFamily);
  },

  setTheme: (id) => {
    if (!hasSkin(id)) return;
    void persistVisual({ theme: id }, { currentTheme: id });
  },

  setFontSize: (px) => {
    if (!(px > 0)) return;
    void persistVisual({ fontSize: px }, { fontSize: px });
  },

  setChatFontSize: (px) => {
    if (!(px > 0)) return;
    void persistVisual({ chatFontSize: px }, { chatFontSize: px });
  },

  setFontFamily: (id) => {
    void persistVisual({ fontFamily: id }, { fontFamily: id });
  },
  };
});

// 首次渲染前应用缓存值，避免无主题变量的 FOUC
applyTheme(getSkin(useThemeStore.getState().currentTheme));
applyFontSize(useThemeStore.getState().fontSize);
applyChatFontSize(useThemeStore.getState().chatFontSize);
applyFontFamily(useThemeStore.getState().fontFamily);

/** 供应用启动时调用：从主进程设置同步皮肤与字号 */
export function loadSkinSettings(): Promise<void> {
  return useThemeStore.getState().load();
}

/** 皮肤列表与切换操作 */
export function useTheme() {
  const currentTheme = useThemeStore((s) => s.currentTheme);
  const fontSize = useThemeStore((s) => s.fontSize);
  const chatFontSize = useThemeStore((s) => s.chatFontSize);
  const fontFamily = useThemeStore((s) => s.fontFamily);
  const setTheme = useThemeStore((s) => s.setTheme);
  const setFontSize = useThemeStore((s) => s.setFontSize);
  const setChatFontSize = useThemeStore((s) => s.setChatFontSize);
  const setFontFamily = useThemeStore((s) => s.setFontFamily);

  return {
    currentTheme,
    fontSize,
    chatFontSize,
    fontFamily,
    setTheme,
    setFontSize,
    setChatFontSize,
    setFontFamily,
    skins,
  };
}

/** 当前皮肤的完整描述（需要 codeTheme / appearance 等元信息的组件使用） */
export function useSkin(): SkinVariant {
  return useThemeStore((s) => getSkin(s.currentTheme));
}

