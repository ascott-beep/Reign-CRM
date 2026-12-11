import Link from "next/link";
import { cookies } from "next/headers";
import { ChevronRight } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { formatWeekday, formatShortDate, formatWeekdayDate, formatTime, formatShortWeekdayOrdinal, isTodayInLondon, startOfTodayInLondon, startOfYearInLondon, currentHourInLondon } from "@/lib/datetime";
import { requireUser, mandateVisibilityWhere } from "@/lib/permissions";
import { DeskPicker } from "@/components/shell/desk-picker";
import { DESK_COOKIE } from "@/lib/desk-cookie";
import { formatConvertedMoney, convertedLabel, cn } from "@/lib/utils";
import { normalizeExchangeRates, convertedTotal } from "@/lib/currency";
import { getWeekAheadEvents } from "@/lib/week-ahead";
import { displayHeadline } from "@/lib/intelligence-signal";
import {
  LIVE_MANDATE_STATUSES,
  MANDATE_STAGE_BAR_LABELS,
  INTELLIGENCE_TYPE_SHORT_LABEL,
  isCandidateInPlay,
  hasNoRecentActivity,
  orgShortName,
  OUTSTANDING_OFFER_STAGE,
} from "@/lib/rules";
import type { CandidateProcessStage } from "@prisma/client";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Overview" };

function roundWord(stage: CandidateProcessStage) {
  if (stage === "FIRST_INTERVIEW") return "first";
  if (stage === "FURTHER_INTERVIEW") return "second";
  if (stage === "FINAL_INTERVIEW") return "final";
  return "latest";
}

export default async function DashboardPage() {
  const user = await requireUser();
  const wid = user.workspaceId;
  const now = new Date();
  const hour = currentHourInLondon();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const startOfToday = startOfTodayInLondon();
  const in7Days = new Date(now);
  in7Days.setDate(in7Days.getDate() + 7);
  const startOfYear = startOfYearInLondon(now);

  const mandateWhere = mandateVisibilityWhere(user);
  const [workspace, cookieStore, consultants] = await Promise.all([
    prisma.workspace.findUniqueOrThrow({ where: { id: wid }, select: { defaultCurrency: true, exchangeRatesToGbp: true } }),
    cookies(),
    prisma.user.findMany({ where: { workspaceId: wid, active: true }, select: { id: true, firstName: true, lastName: true }, orderBy: { firstName: "asc" } }),
  ]);
  const weekAhead = await getWeekAheadEvents(user, mandateWhere, now, in7Days);
  const displayCurrency = workspace.defaultCurrency;
  const ratesToGbp = normalizeExchangeRates(workspace.exchangeRatesToGbp);
  const deskOptions = consultants.map((c) => ({ id: c.id, label: `${c.firstName} ${c.lastName}` }));

  const [
    overdueTasksCount,
    oldestOverdueTask,
    waitingCandidates,
    oppsNoNextStep,
    upcomingInterviews,
    stalledInterview,
    placementsThisYear,
    liveMandatesAll,
    outstandingOffers,
    awaitingFeedback,
    signals,
  ] = await Promise.all([
    prisma.task.count({
      where: { workspaceId: wid, archivedAt: null, status: { in: ["TODO", "IN_PROGRESS"] }, dueDate: { lt: startOfToday } },
    }),
    prisma.task.findFirst({
      where: { workspaceId: wid, archivedAt: null, status: { in: ["TODO", "IN_PROGRESS"] }, dueDate: { lt: startOfToday } },
      orderBy: { dueDate: "asc" },
      select: { title: true, dueDate: true },
    }),
    prisma.candidateProcess.findMany({
      where: {
        stage: { in: ["CONTACT_REQUIRED", "CONTACTED", "INTERESTED"] },
        mandate: { workspaceId: wid, archivedAt: null, ...mandateWhere },
        // Round 10 item 9c: a deleted candidate must not show outside
        // Recently deleted -- deleting a Person archives the Person, not
        // their CandidateProcess rows, so this needs its own guard.
        candidatePerson: { archivedAt: null },
      },
      select: {
        candidatePerson: { select: { firstName: true, lastName: true } },
        activities: { select: { activity: { select: { occurredAt: true } } } },
      },
    }),
    prisma.opportunity.findMany({
      where: { workspaceId: wid, archivedAt: null, stage: { notIn: ["WON", "LOST"] }, primaryNextTaskId: null },
      orderBy: { updatedAt: "desc" },
      select: { hiringOrganization: { select: { name: true } } },
    }),
    prisma.interview.findMany({
      where: {
        scheduledStart: { gte: now, lte: in7Days },
        outcome: "SCHEDULED",
        candidateProcess: { mandate: { workspaceId: wid, archivedAt: null, ...mandateWhere }, candidatePerson: { archivedAt: null } },
      },
      orderBy: { scheduledStart: "asc" },
      select: { scheduledStart: true, candidateProcess: { select: { candidatePerson: { select: { firstName: true, lastName: true } } } } },
    }),
    prisma.candidateProcess.findFirst({
      where: {
        stage: { in: ["FIRST_INTERVIEW", "FURTHER_INTERVIEW", "FINAL_INTERVIEW"] },
        mandate: { workspaceId: wid, archivedAt: null, ...mandateWhere },
        interviews: { none: { scheduledStart: { gte: now }, outcome: "SCHEDULED" } },
      },
      select: { stage: true, mandate: { select: { title: true, hiringOrganization: { select: { name: true } } } } },
    }),
    prisma.placement.findMany({
      where: { mandate: { workspaceId: wid }, placementDate: { gte: startOfYear } },
      select: { feeAmount: true, feeCurrency: true },
    }),
    prisma.mandate.findMany({
      where: { workspaceId: wid, archivedAt: null, status: { in: [...LIVE_MANDATE_STATUSES] }, ...mandateWhere },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        title: true,
        status: true,
        hiringOrganization: { select: { name: true } },
        candidateProcesses: { select: { stage: true } },
      },
    }),
    prisma.candidateProcess.findMany({
      where: {
        stage: OUTSTANDING_OFFER_STAGE,
        mandate: { workspaceId: wid, archivedAt: null, ...mandateWhere },
      },
      orderBy: { stageEnteredAt: "desc" },
      select: { mandate: { select: { title: true, hiringOrganization: { select: { name: true } } } } },
    }),
    prisma.candidateProcess.findMany({
      where: {
        mandate: { workspaceId: wid, archivedAt: null, ...mandateWhere },
        interviews: { some: { outcome: "AWAITING_FEEDBACK" } },
      },
      orderBy: { updatedAt: "desc" },
      select: {
        stage: true,
        candidatePerson: { select: { firstName: true, lastName: true } },
        mandate: { select: { hiringOrganization: { select: { name: true } } } },
      },
    }),
    prisma.intelligenceItem.findMany({
      where: { workspaceId: wid, archivedAt: null, reviewState: "ACCEPTED" },
      orderBy: { dateReceived: "desc" },
      take: 3,
      select: { id: true, title: true, details: true, type: true, confidence: true, commercialRelevance: true, dateReceived: true },
    }),
  ]);

  // --- Today ---------------------------------------------------------------

  const waitingOnYou = waitingCandidates.filter((c) =>
    hasNoRecentActivity(c.activities.map((a) => a.activity.occurredAt), 3, now),
  );
  const waitingNames = waitingOnYou.slice(0, 2).map((c) => `${c.candidatePerson.firstName} ${c.candidatePerson.lastName}`);
  const waitingDetail =
    waitingOnYou.length === 0
      ? ""
      : waitingOnYou.length > 2
        ? `${waitingNames.join(", ")} and ${waitingOnYou.length - 2} more`
        : waitingNames.join(" and ");

  const oppNames = oppsNoNextStep.slice(0, 2).map((o) => o.hiringOrganization.name);
  const oppDetail = oppsNoNextStep.length === 0 ? "" : `${oppNames.join(", ")}${oppsNoNextStep.length > 2 ? ` and ${oppsNoNextStep.length - 2} more` : ""}`;

  const interviewDetail = (() => {
    const first = upcomingInterviews[0];
    if (first) {
      const name = `${first.candidateProcess.candidatePerson.firstName} ${first.candidateProcess.candidatePerson.lastName}`;
      return `${name} · ${formatWeekday(first.scheduledStart)}`;
    }
    if (stalledInterview) {
      return `${orgShortName(stalledInterview.mandate.hiringOrganization.name)} ${stalledInterview.mandate.title}`;
    }
    return "";
  })();

  const oldestOverdueDetail = oldestOverdueTask ? `${oldestOverdueTask.title}, due ${formatShortDate(oldestOverdueTask.dueDate)}` : "";

  const todayRows = [
    // Round 9 bug 7: this counts overdue tasks for everyone, so it has to land
    // on the Tasks page's team view too -- it used to open "mine" instead,
    // which almost never shows the same number and made the two pages look
    // like they disagreed.
    { count: overdueTasksCount, label: "Overdue tasks", detail: oldestOverdueDetail, href: "/tasks?view=team" },
    { count: waitingOnYou.length, label: "Candidates waiting on you", detail: waitingDetail, href: "/mandates" },
    { count: oppsNoNextStep.length, label: "Opportunities with no next step", detail: oppDetail, href: "/opportunities" },
    { count: upcomingInterviews.length, label: "Interviews this week", detail: interviewDetail, href: "/mandates" },
  ];

  // --- KPIs ------------------------------------------------------------------

  const feesPlacedThisYear = convertedTotal(
    placementsThisYear.filter((p) => p.feeAmount).map((p) => ({ amount: Number(p.feeAmount), currency: p.feeCurrency })),
    displayCurrency,
    ratesToGbp,
  );

  const candidatesInPlayTotal = liveMandatesAll.reduce(
    (sum, m) => sum + m.candidateProcesses.filter((c) => isCandidateInPlay(c.stage)).length,
    0,
  );

  const offerWhich = outstandingOffers[0];
  const awaitingWhich = awaitingFeedback[0];

  const kpis = [
    {
      title: convertedLabel("Fees placed", feesPlacedThisYear.approx, displayCurrency),
      value: formatConvertedMoney(feesPlacedThisYear.amount, feesPlacedThisYear.approx, displayCurrency),
      detail: `${placementsThisYear.length} placement${placementsThisYear.length === 1 ? "" : "s"} in ${now.getFullYear()}`,
      valueTone: "pos" as const,
      href: "/reports",
    },
    {
      title: "Live mandates",
      value: String(liveMandatesAll.length),
      detail: `${candidatesInPlayTotal} candidate${candidatesInPlayTotal === 1 ? "" : "s"} in play`,
      valueTone: "accent" as const,
      href: "/mandates",
    },
    {
      title: "Offers outstanding",
      value: String(outstandingOffers.length),
      detail: offerWhich
        ? `${orgShortName(offerWhich.mandate.hiringOrganization.name)} · ${offerWhich.mandate.title}`
        : "None outstanding",
      valueTone: "accent" as const,
      href: "/mandates",
    },
    {
      title: "Awaiting client feedback",
      value: String(awaitingFeedback.length),
      detail: awaitingWhich
        ? `${awaitingWhich.candidatePerson.firstName} ${awaitingWhich.candidatePerson.lastName} · ${orgShortName(awaitingWhich.mandate.hiringOrganization.name)} ${roundWord(awaitingWhich.stage)}`
        : "None waiting",
      valueTone: "accent" as const,
      href: "/mandates",
    },
  ];

  // --- Live mandates panel -----------------------------------------------

  const liveMandatePanelRows = liveMandatesAll.slice(0, 4).map((m) => ({
    id: m.id,
    title: m.title,
    org: m.hiringOrganization.name,
    // Round 6 V1: the full stage name, from the same MANDATE_STAGE_BAR_LABELS the real mandate record's stage bar uses (mandates/stage-bar.tsx) -- not an abbreviation of its own that could drift from it.
    stageLabel: MANDATE_STAGE_BAR_LABELS[m.status as (typeof LIVE_MANDATE_STATUSES)[number]],
  }));

  // --- Market signals --------------------------------------------------------

  const confidenceLabel: Record<string, string> = {
    VERIFIED: "Verified",
    PARTIALLY_VERIFIED: "Partially verified",
    UNVERIFIED: "Unverified",
  };

  // Round 11 Pack B item 1: "bottom gap below the last row equals the page's
  // top padding (28px)" -- main's shared pt-8/pb-10 (32px/40px) are the same
  // for every other page, so instead of changing them there (and shifting
  // every other page's spacing), cancel them for this page alone with a
  // negative margin and apply this page's own equal 28px top and bottom
  // padding. The grid is flex-1 inside this now-full-height box, and its own
  // two lower rows share a grid-template-rows 1fr/1fr so on a taller screen
  // they stretch evenly into the extra space rather than leaving it as dead
  // air above the bottom padding.
  return (
    <div className="-mt-8 -mb-10 flex flex-1 flex-col gap-4 pb-7 pt-7">
      <header className="flex flex-none flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="m-0 text-[22px] font-light leading-tight tracking-[-0.01em] text-[var(--color-ink)]">
            {greeting}, {user.firstName}
          </h1>
          <div className="mt-[3px] text-[13px] text-[var(--color-muted)]">{formatWeekdayDate(now)}</div>
        </div>
        <div data-toolbar className="flex flex-wrap items-center gap-3">
          <DeskPicker options={deskOptions} initialValue={cookieStore.get(DESK_COOKIE)?.value ?? ""} />
        </div>
      </header>

      {/*
        Round 11 Pack B item 1: a single 12-column grid for the whole Overview
        body, 16px gaps, align-items stretch. Each lower box spans exactly two
        of the four card columns (xl:col-span-6, same as two cards' worth of
        the 12-column grid) so every lower box edge lines up with a card
        edge. Below 1280px (xl:) the four number cards go 2-by-2 and every
        other box spans the full width, same order as wide.
      */}
      <div className="grid flex-1 grid-cols-12 items-stretch gap-4" style={{ gridTemplateRows: "auto 1fr 1fr" }}>
        {kpis.map((kpi) => (
          <Link
            key={kpi.title}
            href={kpi.href}
            className="col-span-6 flex flex-col gap-2 rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] px-5 py-4 no-underline xl:col-span-3"
          >
            <span className="text-[13px] text-[var(--color-ink2)]">{kpi.title}</span>
            <span className={cn("text-[30px] font-light leading-none tracking-[-0.03em]", kpi.valueTone === "pos" ? "text-[var(--color-kpi-pos)]" : "text-[var(--color-ai-icon)]")}>
              {kpi.value}
            </span>
            <span className="text-xs text-[var(--color-muted)]">{kpi.detail}</span>
          </Link>
        ))}

        <div className="col-span-12 flex flex-col rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] px-6 pb-2.5 pt-[18px] xl:col-span-6">
          <div className="flex items-baseline justify-between">
            <h2 className="m-0 text-[15px] font-medium">Today</h2>
            <Link href="/tasks" className="flex items-center gap-0.5 text-[12.5px] text-[var(--color-ink2)] no-underline">
              View all
              <ChevronRight className="h-3 w-3" strokeWidth={1.8} />
            </Link>
          </div>
          <div className="mt-2 flex flex-col">
            {todayRows.map((row) => (
              <Link key={row.label} href={row.href} className="flex items-center gap-4 border-t border-[var(--color-line)] py-2 text-[var(--color-ink)] no-underline">
                <span className="w-[34px] shrink-0 text-2xl font-light leading-none tracking-[-0.02em] text-[var(--color-ink)]">{row.count}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px]">{row.label}</span>
                  <span className="mt-0.5 block text-xs text-[var(--color-muted)]">{row.detail}</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--color-muted)]" strokeWidth={1.8} />
              </Link>
            ))}
          </div>
        </div>

        <div className="col-span-12 flex flex-col rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] px-6 pb-2.5 pt-[18px] xl:col-span-6">
          <div className="flex items-baseline justify-between">
            <h2 className="m-0 text-[15px] font-medium">Live mandates</h2>
            <Link href="/mandates" className="flex items-center gap-0.5 text-[12.5px] text-[var(--color-ink2)] no-underline">
              View all
              <ChevronRight className="h-3 w-3" strokeWidth={1.8} />
            </Link>
          </div>
          <div className="mt-2 flex flex-col">
            {liveMandatePanelRows.length === 0 ? (
              <p className="py-6 text-sm text-[var(--color-muted)]">No live mandates yet.</p>
            ) : (
              liveMandatePanelRows.map((m) => (
                <Link key={m.id} href={`/mandates/${m.id}`} className="flex items-center justify-between gap-4 border-t border-[var(--color-line)] py-2 text-[var(--color-ink)] no-underline">
                  <span className="min-w-0">
                    <span className="block text-[13.5px]">{m.title}</span>
                    <span className="mt-0.5 block text-xs text-[var(--color-muted)]">{m.org}</span>
                  </span>
                  <span className="shrink-0 text-right text-[12.5px] text-[var(--color-ink2)]">{m.stageLabel}</span>
                </Link>
              ))
            )}
          </div>
        </div>

        <div className="col-span-12 flex flex-col rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] px-6 pb-2.5 pt-[18px] xl:col-span-6">
          <div className="flex items-baseline justify-between">
            <h2 className="m-0 text-[15px] font-medium">Your week</h2>
            <a
              href="https://calendar.google.com/calendar/u/0/r/week"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-0.5 text-[12.5px] text-[var(--color-ink2)] no-underline"
            >
              View all
              <ChevronRight className="h-3 w-3" strokeWidth={1.8} />
            </a>
          </div>
          <div className="mt-2 flex flex-col">
            {weekAhead.events.length === 0 ? (
              <p className="py-6 text-sm text-[var(--color-muted)]">Nothing booked this week.</p>
            ) : (
              weekAhead.events.map((e, i) => {
                const row = (
                  <span className="flex items-center gap-4 border-t border-[var(--color-line)] py-2 text-[var(--color-ink)] no-underline">
                    <span className="w-[62px] shrink-0 text-[13.5px]">{isTodayInLondon(e.start) ? "Today" : formatShortWeekdayOrdinal(e.start)}</span>
                    <span className="w-[48px] shrink-0 text-[13.5px] text-[var(--color-muted)]">{formatTime(e.start)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px]">{e.title}</span>
                      {e.subLabel ? <span className="mt-0.5 block text-xs text-[var(--color-muted)]">{e.subLabel}</span> : null}
                    </span>
                  </span>
                );
                if (e.href) {
                  return (
                    <Link key={i} href={e.href} className="no-underline">
                      {row}
                    </Link>
                  );
                }
                if (e.externalHref) {
                  return (
                    <a key={i} href={e.externalHref} target="_blank" rel="noopener noreferrer" className="no-underline">
                      {row}
                    </a>
                  );
                }
                return <div key={i}>{row}</div>;
              })
            )}
          </div>
        </div>

        <div className="col-span-12 flex flex-col rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] px-6 pb-2.5 pt-[18px] xl:col-span-6">
          <div className="flex items-baseline justify-between">
            <h2 className="m-0 text-[15px] font-medium">Market signals</h2>
            <Link href="/intelligence" className="flex items-center gap-0.5 text-[12.5px] text-[var(--color-ink2)] no-underline">
              View all
              <ChevronRight className="h-3 w-3" strokeWidth={1.8} />
            </Link>
          </div>
          <div className="mt-2 flex flex-col">
            {signals.length === 0 ? (
              <p className="py-6 text-sm text-[var(--color-muted)]">No signals logged yet.</p>
            ) : (
              signals.map((s) => (
                <Link key={s.id} href="/intelligence" className="flex items-start gap-3.5 border-t border-[var(--color-line)] py-2.5 text-[var(--color-ink)] no-underline">
                  <span className="w-[92px] shrink-0 whitespace-nowrap rounded-[4px] bg-[var(--color-chip-strong)] px-1 py-0.5 text-center text-[11.5px] text-[var(--color-chip-strong-ink)]">
                    {INTELLIGENCE_TYPE_SHORT_LABEL[s.type]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 block text-[13.5px]">{displayHeadline(s.title, s.details)}</span>
                    <span className="mt-0.5 block text-xs text-[var(--color-muted)]">
                      {confidenceLabel[s.confidence]} · {formatShortDate(s.dateReceived)}
                    </span>
                  </span>
                </Link>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
