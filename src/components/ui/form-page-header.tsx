"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

function SubmitButton({ submitLabel }: { submitLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? "Saving…" : submitLabel}
    </Button>
  );
}

/** Round 5 screens 02-06: title, Cancel and Save sit in a header that sticks to the top of the page while the form scrolls below it. */
export function FormPageHeader({
  section,
  title,
  submitLabel,
  onCancel,
  maxWidthClassName = "max-w-[960px]",
}: {
  section: string;
  title: string;
  submitLabel: string;
  onCancel: () => void;
  /** Must match the form's own content width below, so the header lines up with its edges. */
  maxWidthClassName?: string;
}) {
  return (
    // Round 11 A1: a sticky element can never rest above the PADDING edge of
    // its scrolling ancestor -- <main> (see (app)/layout.tsx) has pt-8, so
    // `top-0` always clamped this at y=32, no matter the margin on this div;
    // a negative margin only overshoots past that clamp and gets pulled back
    // to the same y=32, which is why the old -mx-3/-mt-2.5 and a later,
    // larger -mt-8 both still left a band where scrolled-past form content
    // showed above the "stuck" header. `top: -32px` (-top-8) moves the clamp
    // line itself up to main's true border edge, so once stuck this sits at
    // y=0 with nothing able to render above it; -mx-10 still bleeds it
    // sideways to match (horizontal position isn't sticky-constrained, so a
    // plain negative margin works there).
    <div className="sticky -top-8 z-10 -mx-10 mb-5 border-b border-[var(--color-line)] bg-[var(--color-bg)] px-10 pb-4 pt-2.5">
      {/* Round 11 B4 rule 1: the breadcrumb, title and buttons line up with
          the form grid below, not with main's own full-width gutters. */}
      <div className={`mx-auto flex w-full ${maxWidthClassName} items-center justify-between`}>
        <div>
          <div className="text-[13px] text-[var(--color-ink-subtle)]">{section}</div>
          <h1 className="m-0 text-[22px] font-light leading-tight tracking-[-0.01em] text-[var(--color-ink)]">{title}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <SubmitButton submitLabel={submitLabel} />
        </div>
      </div>
    </div>
  );
}
