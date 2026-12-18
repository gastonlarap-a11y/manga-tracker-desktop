import { Card, CardTitle, cn } from "@galarap/ui";
import type { LucideIcon } from "lucide-react";
import type { HTMLAttributes, ReactNode } from "react";

/**
 * The parts every section of the settings is drawn with, shared by
 * Settings.tsx, Backup.tsx and Updates.tsx. Kit components, with the window's
 * own type and colours on top.
 */

/** One section: a card with its glyph and its title. Content, so solid, not glass. */
export function SettingsCard({
  Icon,
  title,
  children,
}: {
  Icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <Card className="gap-2.5 px-4.5 py-4 shadow-none">
      <CardTitle className="flex items-center gap-2.5 text-[0.95rem] leading-snug font-[680]">
        <Icon aria-hidden="true" className="size-4.5 text-(--accent)" />
        {title}
      </CardTitle>
      {children}
    </Card>
  );
}

type Tone = "plain" | "good" | "bad" | "quiet";

const TONES: Record<Tone, string> = {
  plain: "text-(--text-2)",
  good: "text-success",
  bad: "text-danger",
  quiet: "text-(--text-3) text-[0.8rem]",
};

/** An explanation beside the controls, coloured by what it reports. */
export function Note({
  tone = "plain",
  className,
  ...props
}: HTMLAttributes<HTMLParagraphElement> & { tone?: Tone }) {
  return (
    <p
      className={cn("m-0 text-left text-[0.88rem] text-pretty", TONES[tone], className)}
      {...props}
    />
  );
}

/**
 * An error from the service, shown verbatim under the sentence the window
 * wrote: it is the only text that says what actually failed, and paraphrasing
 * it would lose the detail.
 */
export function Reason({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "mt-1.5 block rounded-sm bg-(--bad-soft) px-3 py-2.5 font-mono text-[0.8rem] font-normal break-words whitespace-pre-wrap text-(--bad) select-text",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** A box inside a section, for one group of controls. */
export function Inset({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-2.5 rounded-md border border-(color:--line) bg-(--surface-2) p-3.5">
      {children}
    </div>
  );
}

/** A row of buttons. */
export function Actions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}
