"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, SquareCheck, Phone, User, Building2, TrendingUp, Briefcase, Upload, FileStack } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * d08 "Quick create" — order and icons match the reference exactly. Round 5
 * Part A item 9: titles only, no visible letter shortcuts.
 *
 * Round 8 Part E (R8NewMenu): "Log activity" (shortcut A) is gone from this
 * menu, replaced by "Call notes" (shortcut C) in the same slot -- Email/
 * Meeting/Note logging still works exactly as before via the inline
 * composer buttons on each record's Timeline tab, this only removes the
 * menu's own redundant "Log activity" entry (nothing else linked to
 * /activities/new or the old "a" shortcut).
 */
const QUICK_CREATE_LINKS = [
  { label: "Task", href: "/tasks/new", icon: SquareCheck, key: "t" },
  { label: "Call notes", href: "/call-notes?new=1", icon: Phone, key: "c" },
  { label: "Person", href: "/people/new", icon: User, key: "p" },
  { label: "Organisation", href: "/organisations/new", icon: Building2, key: "o" },
  { label: "Opportunity", href: "/opportunities/new", icon: TrendingUp, key: "n" },
  { label: "Mandate", href: "/mandates/new", icon: Briefcase, key: "m" },
];

export function QuickCreate({ collapsed = false }: { collapsed?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const match = QUICK_CREATE_LINKS.find((l) => l.key === e.key.toLowerCase());
      if (match) {
        e.preventDefault();
        setOpen(false);
        router.push(match.href);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, router]);

  return (
    // modal={false}: this sits in the persistent sidebar next to the
    // notification bell. Radix's default modal dropdown sets
    // `body { pointer-events: none }` while open and lifts it only on its
    // own dismiss -- leaving this one open (or mid-dismiss) made every other
    // sidebar control, including the bell, briefly unclickable.
    <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
      <DropdownMenuTrigger asChild>
        {collapsed ? (
          <Button size="icon" aria-label="New" title="New">
            <Plus className="h-[14px] w-[14px]" />
          </Button>
        ) : (
          // Round 11 A3: pl-[10px] (no border here, so no +1px needed),
          // icon centred in an 18px box, 11px gap, word line height 18px --
          // overriding the Button default [&_svg]:size-[14px] on this one
          // button only, not the shared component.
          <Button className="flex-1 justify-start gap-[11px] pl-[10px] [&_svg]:size-4">
            <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center">
              <Plus />
            </span>
            <span className="leading-[18px]">New</span>
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[240px]">
        {QUICK_CREATE_LINKS.map((link) => (
          <DropdownMenuItem key={link.href} asChild className="h-[38px] px-2.5">
            <Link href={link.href} className="flex items-center gap-2.5">
              <link.icon className="h-[15px] w-[15px] text-[var(--color-ink2)]" />
              <span className="flex-1">{link.label}</span>
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        {/* Round 8 Part D: "Candidates from CVs" -- opens the Add-from-CVs dialog on the People list page. */}
        <DropdownMenuItem asChild className="h-[38px] px-2.5">
          <Link href="/people?addFromCvs=1" className="flex items-center gap-2.5">
            <FileStack className="h-[15px] w-[15px] text-[var(--color-ink2)]" />
            <span className="flex-1">Candidates from CVs</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="h-[38px] px-2.5">
          <Link href="/import" className="flex items-center gap-2.5">
            <Upload className="h-[15px] w-[15px] text-[var(--color-ink2)]" />
            <span className="flex-1">Import</span>
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
