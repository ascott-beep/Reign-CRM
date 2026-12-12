"use client";

import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "@/lib/utils";

const Tabs = TabsPrimitive.Root;

const TabsList = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      // No fixed height here: with `overflow-x-auto` set and no explicit `overflow-y`,
      // browsers compute overflow-y as `auto` too (CSS Overflow Module 3's visible/non-visible
      // pairing rule) -- a fixed h-9 shorter than a trigger's own box (text + padding + its
      // 2px active border) then clips that border right off, so the active tab's underline
      // silently disappears. Letting the row size to its tallest child removes the mismatch.
      "inline-flex items-center gap-7 border-b border-[var(--color-border)] overflow-x-auto",
      className,
    )}
    {...props}
  />
));
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      "inline-flex items-center whitespace-nowrap border-b-2 border-transparent px-0 py-2 text-[14.5px] font-normal text-[var(--color-ink-subtle)] transition-colors hover:text-[var(--color-ink)] data-[state=active]:border-[var(--color-ink)] data-[state=active]:text-[var(--color-ink)] focus-visible:outline-none",
      className,
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn("mt-4 focus-visible:outline-none", className)}
    {...props}
  />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };
