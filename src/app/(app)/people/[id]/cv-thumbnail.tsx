/**
 * Round 8 Part D (R8CVCard): the Uploaded CV card's "first-page-style"
 * thumbnail. A true rendered first page would need pdf.js (explicitly out
 * of scope for this round -- see the brief on the inline preview), so this
 * is the same honest placeholder the picture itself draws: the candidate's
 * name as a header and a few grey bars standing in for body text, not a
 * claim that this is an actual render of the file's first page.
 */
export function CvThumbnail({ name }: { name: string }) {
  return (
    <div className="flex aspect-[4/3] w-full items-start justify-center rounded-[6px] bg-[var(--color-sunk)] p-3">
      <div className="w-[70%] rounded-[2px] bg-[var(--color-card)] p-2.5 shadow-sm">
        <p className="m-0 mb-2 truncate text-[10px] font-semibold text-[var(--color-ink)]">{name}</p>
        <div className="flex flex-col gap-1">
          <div className="h-[3px] w-full rounded-full bg-[var(--color-line)]" />
          <div className="h-[3px] w-[85%] rounded-full bg-[var(--color-line)]" />
          <div className="h-[3px] w-[60%] rounded-full bg-[var(--color-line)]" />
        </div>
      </div>
    </div>
  );
}
