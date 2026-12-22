/**
 * 只读代码高亮视图
 *
 * 文件树预览与知识库文档预览共用：按当前皮肤主题用 Shiki 高亮，高亮包按需
 * 动态加载；加载中 / 超大文件 / 高亮失败时退回等宽纯文本。
 */

import { useEffect, useState } from "react";
import { useSkin } from "../../hooks/useTheme";
import { stripPreTag } from "../../lib/utils";

interface CodeViewProps {
  code: string;
  language: string;
  /** 外层容器类名；默认铺满并自带滚动与内边距 */
  className?: string;
  /** 额外作用在 <pre> 上的类名 */
  preClassName?: string;
}

const DEFAULT_WRAPPER_CLASS = "h-full overflow-auto p-4";

export function CodeView({
  code,
  language,
  className = DEFAULT_WRAPPER_CLASS,
  preClassName = "",
}: CodeViewProps) {
  const { codeTheme } = useSkin();
  const requestKey = `${language}\u0000${codeTheme}\u0000${code}`;
  const [rendered, setRendered] = useState<{
    key: string;
    html: string | null;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    let cancelTask: (() => void) | null = null;

    void import("../../lib/shiki")
      .then((shiki) => {
        if (cancelled) return;
        cancelTask = shiki.highlightCodeScheduled(
          code,
          language,
          codeTheme,
          (html) => {
            if (cancelled) return;
            setRendered({
              key: requestKey,
              html: html ? stripPreTag(html) : null,
            });
          },
        );
      })
      .catch(() => {
        // 加载失败保持纯文本
      });

    return () => {
      cancelled = true;
      cancelTask?.();
    };
  }, [requestKey, code, language, codeTheme]);

  /** 只在结果与当前代码 / 主题 / 语言完全匹配时展示，避免切换文件时闪旧高亮 */
  const highlighted = rendered?.key === requestKey ? rendered.html : null;
  const preClass = (extra: string) =>
    `min-h-full whitespace-pre font-mono ui-type-body ${extra}`.trim();

  return (
    <div className={className}>
      {highlighted ? (
        <pre
          className={preClass(preClassName)}
          dangerouslySetInnerHTML={{ __html: highlighted }}
        />
      ) : (
        <pre className={preClass(`text-text-secondary ${preClassName}`)}>
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}
