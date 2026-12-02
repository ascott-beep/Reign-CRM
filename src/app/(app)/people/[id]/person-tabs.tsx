"use client";

import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * Round 8 Part D (R8CandidateCV): the CV and documents tab uses the full
 * content width for its own two-column layout (CV preview + Documents
 * panel) rather than sitting in the narrow main column beside the usual
 * Contact/Package/PE aside -- the aside's own cards (and the CV card,
 * which only belongs "on the Searches and Timeline tabs" per the brief)
 * only make sense next to the other tabs. Tab switching needs to be known
 * here, client-side, to decide that -- hence lifting the Tabs state out of
 * the plain server-rendered markup page.tsx used before this.
 */
export function PersonTabs({
  defaultTab,
  tabs,
  contents,
  aside,
  fullWidthTabs = [],
}: {
  defaultTab: string;
  tabs: { value: string; label: string }[];
  contents: Record<string, React.ReactNode>;
  aside: React.ReactNode;
  fullWidthTabs?: string[];
}) {
  const [value, setValue] = useState(defaultTab);
  const showAside = !fullWidthTabs.includes(value);

  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className={showAside ? "flex min-w-0 flex-[2_1_540px] flex-col gap-4" : "flex min-w-0 flex-1 flex-col gap-4"}>
        <Tabs value={value} onValueChange={setValue}>
          <TabsList>
            {tabs.map((t) => (
              <TabsTrigger key={t.value} value={t.value}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {Object.entries(contents).map(([key, node]) => (
            <TabsContent key={key} value={key} className="flex flex-col gap-6">
              {node}
            </TabsContent>
          ))}
        </Tabs>
      </div>
      {showAside ? <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">{aside}</aside> : null}
    </div>
  );
}
