"use client";

import { createContext, useContext, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Tabs } from "@/components/ui/tabs";

const SetTabContext = createContext<(value: string) => void>(() => {});

/** Round 11 Pack C (C12): the Overview tab's "View all" link needs to switch the outer Tabs to Candidates -- this context carries that setter down to it without lifting the whole tab tree into one giant client component. */
export function useSetMandateTab() {
  return useContext(SetTabContext);
}

export function MandateTabsRoot({ defaultValue, children }: { defaultValue: string; children: React.ReactNode }) {
  const [value, setValue] = useState(defaultValue);
  return (
    <SetTabContext.Provider value={setValue}>
      <Tabs value={value} onValueChange={setValue}>
        {children}
      </Tabs>
    </SetTabContext.Provider>
  );
}

export function ViewAllCandidatesLink() {
  const setTab = useSetMandateTab();
  return (
    <button type="button" onClick={() => setTab("candidates")} className="flex items-center gap-0.5 text-[13px] text-[var(--color-accent)]">
      View all <ChevronRight className="h-3.5 w-3.5" />
    </button>
  );
}
