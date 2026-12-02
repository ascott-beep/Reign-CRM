const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/** Round 8 Part C: Undo is only offered within 7 days of the run, only once, and only for an admin or the person who ran it. */
export function canUndoJob(job: { createdById: string; createdAt: Date; undoneAt: Date | null; status: string }, user: { id: string; role: string }): boolean {
  if (job.status !== "COMPLETED") return false;
  if (job.undoneAt) return false;
  if (Date.now() - job.createdAt.getTime() > SEVEN_DAYS_MS) return false;
  return user.role === "ADMIN" || job.createdById === user.id;
}
