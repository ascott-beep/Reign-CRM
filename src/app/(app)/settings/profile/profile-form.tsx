"use client";

import { useRouter } from "next/navigation";
import { useToast } from "@/components/shell/toast-provider";

/**
 * Round 6 U1 — updateProfileAction calls unstable_update, which sets the
 * refreshed session cookie on the Server Action's own response, but a read
 * within that same request/response cycle (the server-rendered Sidebar,
 * part of the parent layout) still sees the request's original cookies --
 * cookies().set() during an action isn't visible to that action's own
 * render pass, only to the next request. Re-verifying live showed the name
 * change landing in the form but NOT in the sidebar until something forced
 * a fresh request, so router.refresh() here (made after the action's
 * response, i.e. after the browser has the new Set-Cookie) is what actually
 * closes the gap, on top of the "Saved" toast the brief also calls for.
 */
export function ProfileForm({ action, children }: { action: (formData: FormData) => Promise<void>; children: React.ReactNode }) {
  const router = useRouter();
  const { showToast } = useToast();

  async function handleSubmit(formData: FormData) {
    await action(formData);
    router.refresh();
    showToast({ kind: "success", title: "Profile saved" });
  }

  return (
    <form action={handleSubmit} className="flex flex-col gap-4">
      {children}
    </form>
  );
}
