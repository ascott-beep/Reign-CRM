import "server-only";
import type { NextRequest } from "next/server";

/**
 * Round 11 Pack C review (item 17): every cron route used to return a plain
 * 401 whether CRON_SECRET was never set on the project or a request simply
 * didn't carry it -- indistinguishable in the logs, which is exactly how a
 * missing env var (Gmail sync, C16) went undiagnosed for days. Now a missing
 * CRON_SECRET logs its own clear error so it shows up in Vercel's function
 * logs the first time a cron fires, instead of looking like a silent 401.
 * Note: Vercel only invokes crons on Production, never on a Preview deploy.
 */
export function isAuthorizedCronRequest(req: NextRequest, routeName: string): boolean {
  if (!process.env.CRON_SECRET) {
    console.error(`[cron:${routeName}] CRON_SECRET is not set -- every cron request will be rejected until it's added in Vercel (Production and Preview).`);
    return false;
  }
  return req.headers.get("authorization") === `Bearer ${process.env.CRON_SECRET}`;
}
