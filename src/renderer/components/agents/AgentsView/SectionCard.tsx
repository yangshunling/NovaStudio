import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { SECTION_CARD_CLASS } from "./form";

export function SectionCard({
  id,
  title,
  description,
  icon: Icon,
  action,
  children,
}: {
  id?: string;
  title: string;
  description?: string;
  icon: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className={SECTION_CARD_CLASS}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center text-text-muted">
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="ui-type-title text-text">{title}</h2>
            {description && (
              <p className="mt-0.5 ui-type-note text-text-muted">
                {description}
              </p>
            )}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
