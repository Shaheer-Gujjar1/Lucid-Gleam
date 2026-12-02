interface EditorialGuidePanelProps {
  eyebrow: string;
  number: string;
  title: string;
  description: string;
  highlights: readonly [string, string, string];
  footer: string;
}

export function EditorialGuidePanel({
  eyebrow,
  number,
  title,
  description,
  highlights,
  footer,
}: EditorialGuidePanelProps) {
  return (
    <aside className="hidden lg:flex rounded-2xl bg-sage-panel p-6 sm:p-7 flex-col justify-between min-h-[340px] border border-border/50">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {eyebrow}
        </p>
        <p className="text-5xl font-bold text-muted-foreground/45 tracking-tight mt-2 tabular-nums">
          {number}
        </p>
        <h2 className="text-lg font-bold text-foreground tracking-tight mt-3">
          {title}
        </h2>
        <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
          {description}
        </p>
        <div className="my-6 h-px bg-foreground/10" />
        <div className="space-y-1 text-xs text-muted-foreground">
          {highlights.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/80 mt-8">
        {footer}
      </p>
    </aside>
  );
}
