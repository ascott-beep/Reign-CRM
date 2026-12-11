"use client";

import { useRouter } from "next/navigation";
import { TaskForm, type LinkContext } from "../task-form";

/** Keeps the /tasks/new route (the global "+ New > Task" entry and direct links) working as the same pop-up, opened immediately over the page. */
export function NewTaskPageClient({
  users,
  currentUserId,
  linkContext,
  linkLabel,
  titleContactName,
  titleOrgName,
  backHref,
}: {
  users: { id: string; firstName: string; lastName: string }[];
  currentUserId: string;
  linkContext: LinkContext;
  linkLabel: string;
  titleContactName?: string;
  titleOrgName?: string;
  backHref: string;
}) {
  const router = useRouter();

  return (
    <TaskForm
      open
      onClose={() => router.push(backHref)}
      onDone={() => router.push(backHref)}
      users={users}
      currentUserId={currentUserId}
      linkContext={linkContext}
      linkLabel={linkLabel}
      titleContactName={titleContactName}
      titleOrgName={titleOrgName}
    />
  );
}
