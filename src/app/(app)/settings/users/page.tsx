import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/permissions";
import { PermissionDeniedState } from "@/components/shell/states";
import { initials, cn } from "@/lib/utils";
import { formatRelativeToNowStrict, formatTime, isTodayInLondon, isYesterdayInLondon } from "@/lib/datetime";
import { isEmailConfigured } from "@/lib/email";
import { InviteUserDialog } from "../settings-dialogs";
import { UserRowMenu } from "../user-row-controls";
import { UserRoleSelect } from "./user-role-select";

/**
 * Round 10 item 9a's narrow-window fix, built the same way as the People
 * list: Last signed in drops off first as the table narrows, then Status,
 * then Role, each via its own @max container breakpoint -- Name keeps a
 * 160px floor and the ⋯ menu's own 36px column is never dropped, so neither
 * ever gets squashed or pushed past the edge.
 */
const USERS_GRID_COLS =
  "grid grid-cols-[minmax(160px,2fr)_150px_160px_150px_36px] " +
  "@max-[750px]:grid-cols-[minmax(160px,2fr)_150px_160px_36px] " +
  "@max-[550px]:grid-cols-[minmax(160px,2fr)_150px_36px] " +
  "@max-[380px]:grid-cols-[minmax(160px,1fr)_36px]";

type UserStatus = "ACTIVE" | "INVITED" | "DEACTIVATED";

function statusOf(u: { passwordHash: string | null; active: boolean }): UserStatus {
  if (!u.passwordHash) return "INVITED";
  return u.active ? "ACTIVE" : "DEACTIVATED";
}

const STATUS_DOT: Record<UserStatus, string> = {
  ACTIVE: "bg-[var(--color-pos)]",
  INVITED: "bg-[var(--color-warn)]",
  DEACTIVATED: "bg-[var(--color-muted)]",
};

const STATUS_TEXT: Record<UserStatus, string> = {
  ACTIVE: "text-[var(--color-ink)]",
  INVITED: "text-[var(--color-warn)]",
  DEACTIVATED: "text-[var(--color-muted)]",
};

function statusText(u: { passwordHash: string | null; lastLoginAt: Date | null; createdAt: Date }, status: UserStatus): string {
  if (status === "INVITED") return `Invited ${formatRelativeToNowStrict(u.createdAt, { addSuffix: true })}`;
  if (status === "DEACTIVATED") return "Deactivated";
  return "Active";
}

/** Round 6 U3: "Invite sent" is only true once email is actually configured (see InviteUserDialog); otherwise the invite was created, not sent, and the link had to be copied instead. */
function lastSignedInText(u: { passwordHash: string | null; lastLoginAt: Date | null; createdAt: Date }, emailConfigured: boolean): string {
  if (!u.passwordHash) return `${emailConfigured ? "Invite sent" : "Invite created"} ${formatRelativeToNowStrict(u.createdAt, { addSuffix: true })}`;
  if (!u.lastLoginAt) return "Never";
  if (isTodayInLondon(u.lastLoginAt)) return `Today, ${formatTime(u.lastLoginAt)}`;
  if (isYesterdayInLondon(u.lastLoginAt)) return "Yesterday";
  return formatRelativeToNowStrict(u.lastLoginAt, { addSuffix: true });
}

export default async function SettingsUsersPage() {
  const user = await requireUser();
  if (user.role !== "ADMIN") return <PermissionDeniedState description="This page is administrator-only." />;
  const users = await prisma.user.findMany({ where: { workspaceId: user.workspaceId }, orderBy: { firstName: "asc" } });
  const emailConfigured = isEmailConfigured();

  const invitedCount = users.filter((u) => !u.passwordHash).length;
  const summary = `${users.length} people${invitedCount > 0 ? ` · ${invitedCount} invite${invitedCount === 1 ? "" : "s"} waiting` : ""}`;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="m-0 text-lg font-medium text-[var(--color-ink)]">Users</h2>
          <div className="mt-1 text-sm text-[var(--color-ink-subtle)]">{summary}</div>
        </div>
        <InviteUserDialog />
      </div>

      <section className="@container rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] px-5 pb-1">
        <div className={USERS_GRID_COLS + " items-center gap-4 py-2.5 text-[12.5px] text-[var(--color-muted)]"}>
          <span>Name</span>
          <span className="@max-[380px]:hidden">Role</span>
          <span className="@max-[550px]:hidden">Status</span>
          <span className="@max-[750px]:hidden">Last signed in</span>
          <span />
        </div>
        {users.map((u) => {
          const status = statusOf(u);
          return (
            <div key={u.id} className={USERS_GRID_COLS + " min-h-[58px] items-center gap-4 border-t border-[var(--color-line)] text-[13.5px]"}>
              <span className="flex min-w-0 items-center gap-3">
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11.5px] font-semibold",
                    status === "DEACTIVATED" ? "bg-[var(--color-chip)] text-[var(--color-muted)]" : "bg-[var(--color-navy)] text-[var(--color-navy-ink)]",
                  )}
                >
                  {initials(u.firstName, u.lastName)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-medium text-[var(--color-ink)]">{u.firstName} {u.lastName}</span>
                  <span className="block truncate text-[12.5px] text-[var(--color-muted)]">{u.email}</span>
                </span>
              </span>
              <span className="@max-[380px]:hidden">
                <UserRoleSelect userId={u.id} role={u.role} disabled={!u.active} />
              </span>
              <span className={cn("@max-[550px]:hidden flex items-center gap-1.5", STATUS_TEXT[status])}>
                <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", STATUS_DOT[status])} />
                {statusText(u, status)}
              </span>
              <span className="@max-[750px]:hidden truncate text-[var(--color-ink2)]">{lastSignedInText(u, emailConfigured)}</span>
              <UserRowMenu
                userId={u.id}
                firstName={u.firstName}
                lastName={u.lastName}
                email={u.email}
                active={u.active}
                isSelf={u.id === user.id}
                hasPassword={Boolean(u.passwordHash)}
                otherActiveUsers={users.filter((o) => o.id !== u.id && o.active && Boolean(o.passwordHash))}
              />
            </div>
          );
        })}
      </section>
    </div>
  );
}
