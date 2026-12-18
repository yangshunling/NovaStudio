import { useRef, useState } from "react";
import { SECTION_NAV } from "./form";
import type { SectionId } from "./form";

/** 右侧配置区：滚动容器 + 当前分区 */
export function useSectionScroll() {
  const contentRef = useRef<HTMLDivElement>(null);
  const [activeSection, setActiveSection] = useState<SectionId>("connection");
  const scrollToSection = (id: SectionId) => {
    // 系统开启「减少动态效果」时用即时滚动，避免 JS smooth 绕过 CSS 规则
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    document
      .getElementById(`agent-${id}`)
      ?.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    setActiveSection(id);
  };

  /** 滚动时高亮离顶部最近的分区 */
  const handleContentScroll = () => {
    const container = contentRef.current;
    if (!container) return;
    // 以容器顶部往下约 280px 作为「正在阅读」的分界，避免要等分区顶到
    // 吸顶导航下面才切换高亮
    const threshold =
      container.getBoundingClientRect().top +
      Math.min(280, container.clientHeight * 0.35);
    let current: SectionId = "connection";
    for (const item of SECTION_NAV) {
      const element = document.getElementById(`agent-${item.id}`);
      if (element && element.getBoundingClientRect().top <= threshold) {
        current = item.id;
      }
    }
    setActiveSection(current);
  };

  return { contentRef, activeSection, scrollToSection, handleContentScroll };
}
