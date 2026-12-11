import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/permissions";
import { PageHeader } from "@/components/shell/page-header";
import { isBeforeTodayInLondon, isTodayInLondon, isTomorrowThroughComingSundayInLondon } from "@/lib/datetime";
import { QuickAddTask } from "./quick-add";
import { LinkSegmentedToggle } from "@/components/ui/segmented-toggle";
import { computeSuggestions } from "./suggestions";
import { TaskBoard } from "./task-board";
import type { Prisma } from "@prisma/client";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Tasks" };

const TASK_INCLUDE = {
  assignedUser: { select: { id: true, firstName: true, lastName: true } },
  organizations: { select: { organizationId: true, organization: { select: { name: true } } } },
  people: { select: { personId: true, person: { select: { firstName: true, lastName: true } } } },
  opportunities: { select: { opportunityId: true, opportunity: { select: { name: true } } } },
  mandates: { select: { mandateId: true, mandate: { select: { title: true, hiringOrganization: { select: { name: true } } } } } },
  candidateProcesses: {
    select: { candidateProcessId: true, candidateProcess: { select: { mandateId: true, candidatePerson: { select: { firstName: true, lastName: true } }, mandate: { select: { title: true } } } } },
  },
  intelligenceItems: { select: { intelligenceItemId: true, intelligenceItem: { select: { title: true } } } },
} satisfies Prisma.TaskInclude;

export type TaskWithLinks = Prisma.TaskGetPayload<{ include: typeof TASK_INCLUDE }>;

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/** Urgent tasks sort to the top of their group; everything else keeps its due-date order (Array.sort is a stable sort). */
function urgentFirst(tasks: TaskWithLinks[]): TaskWithLinks[] {
  return [...tasks].sort((a, b) => (b.priority === "URGENT" ? 1 : 0) - (a.priority === "URGENT" ? 1 : 0));
}

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const view = sp.view === "team" ? "team" : "mine";

  const where: Prisma.TaskWhereInput = { workspaceId: user.workspaceId, archivedAt: null };
  if (view === "mine") where.assignedUserId = user.id;

  const thirtyDaysAgo = new Date(new Date().getTime() - THIRTY_DAYS_MS);
  const [openTasks, doneTasks, suggestions, users] = await Promise.all([
    prisma.task.findMany({ where: { ...where, status: { in: ["TODO", "IN_PROGRESS"] } }, include: TASK_INCLUDE, orderBy: { dueDate: "asc" } }),
    prisma.task.findMany({
      where: { ...where, status: "COMPLETED", completedAt: { gte: thirtyDaysAgo } },
      include: TASK_INCLUDE,
      orderBy: { completedAt: "desc" },
    }),
    view === "mine" ? computeSuggestions(user.workspaceId) : Promise.resolve([]),
    prisma.user.findMany({ where: { workspaceId: user.workspaceId, active: true }, select: { id: true, firstName: true, lastName: true }, orderBy: { firstName: "asc" } }),
  ]);

  const overdue = urgentFirst(openTasks.filter((t) => isBeforeTodayInLondon(t.dueDate)));
  const dueToday = urgentFirst(openTasks.filter((t) => isTodayInLondon(t.dueDate)));
  const thisWeek = urgentFirst(openTasks.filter((t) => isTomorrowThroughComingSundayInLondon(t.dueDate)));
  const later = urgentFirst(
    openTasks.filter((t) => !isBeforeTodayInLondon(t.dueDate) && !isTodayInLondon(t.dueDate) && !isTomorrowThroughComingSundayInLondon(t.dueDate)),
  );

  const groups = [
    { key: "overdue", label: "Overdue", tasks: overdue, alwaysShow: false },
    { key: "today", label: "Today", tasks: dueToday, alwaysShow: true },
    { key: "thisWeek", label: "This week", tasks: thisWeek, alwaysShow: false },
    { key: "later", label: "Later", tasks: later, alwaysShow: false },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Tasks"
        actions={
          <LinkSegmentedToggle
            name="Mine or team"
            value={view}
            options={[
              { value: "mine", label: "Mine", href: "/tasks?view=mine" },
              { value: "team", label: "Team", href: "/tasks?view=team" },
            ]}
          />
        }
        user={user}
        hideDeskPicker
      />

      <QuickAddTask currentUserId={user.id} />

      <TaskBoard groups={groups} doneTasks={doneTasks} suggestions={suggestions} view={view} users={users} currentUserId={user.id} />
    </div>
  );
}
