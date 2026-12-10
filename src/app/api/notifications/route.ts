import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { backfillStaleTaskAssignedNotifications } from "@/lib/notifications";
import type { SessionUser } from "@/lib/permissions";

/** Round 4 screen 05 (R4Notifications) — list the current user's notifications for the bell panel. */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = session.user as SessionUser;

  const [notifications, unreadCount] = await Promise.all([
    prisma.inAppNotification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.inAppNotification.count({ where: { userId: user.id, readAt: null } }),
  ]);

  // Round 11 A6: "Existing notifications show the new wording too" -- rewrite
  // any pre-Round-9 row once, in place, rather than a separate migration script.
  const updates = await backfillStaleTaskAssignedNotifications(notifications);
  const freshened = updates.size === 0 ? notifications : notifications.map((n) => (updates.has(n.id) ? { ...n, ...updates.get(n.id)! } : n));

  return NextResponse.json({ notifications: freshened, unreadCount });
}
