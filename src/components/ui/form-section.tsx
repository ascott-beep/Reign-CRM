/** Round 11 B4/B6: the shared 920px form grid -- a 200px title column, a 40px gap, then the two equal field columns with their own 20px gap. */
export function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[200px_1fr] gap-x-10">
      <h2 className="pt-2 text-[15px] font-medium">{title}</h2>
      <div className="grid grid-cols-2 gap-x-5 gap-y-4">{children}</div>
    </div>
  );
}

/** A hairline rule with 28px above and below, separating one section from the next. */
export function SectionDivider() {
  return <div className="my-7 border-t border-[var(--color-line)]" />;
}
