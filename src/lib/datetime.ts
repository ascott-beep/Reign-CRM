import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { formatDistanceToNow as dfFormatDistanceToNow, formatDistanceToNowStrict as dfFormatDistanceToNowStrict } from "date-fns";

/**
 * Round 4 Part A item 5 (React error #418, hydration): every date must render
 * the same string on the server and in the browser, whatever timezone either
 * machine is actually set to. Pin everything to UK time (ground rule 5) with
 * one shared helper instead of calling date-fns' format() directly, which
 * uses each environment's own local timezone and so can disagree between
 * server and client.
 */
const LONDON = "Europe/London";

export function formatInLondon(date: Date | string | number, pattern: string): string {
  return formatInTimeZone(date, LONDON, pattern);
}

/** "27th Nov 2026" */
export function formatDate(date: Date | string | number): string {
  return formatInLondon(date, "do MMM yyyy");
}

/** "27th Nov" */
export function formatShortDate(date: Date | string | number): string {
  return formatInLondon(date, "do MMM");
}

/** "27th November 2026" */
export function formatLongDate(date: Date | string | number): string {
  return formatInLondon(date, "do MMMM yyyy");
}

/** "Mon 11th Jan 2027" — the date menu's own text input display (R6 screen 08). */
export function formatDateMenu(date: Date | string | number): string {
  return formatInLondon(date, "EEE do MMM yyyy");
}

/** "Nov 2026" */
export function formatMonthYear(date: Date | string | number): string {
  return formatInLondon(date, "MMM yyyy");
}

/** "Sun 29th Nov" -- Tasks quick add's "Task added for ..." toast (R6 T2). */
export function formatShortWeekdayDate(date: Date | string | number): string {
  return formatInLondon(date, "EEE do MMM");
}

/** "14:05" */
export function formatTime(date: Date | string | number): string {
  return formatInLondon(date, "HH:mm");
}

/** "27th Nov 2026 14:05" */
export function formatDateTime(date: Date | string | number): string {
  return formatInLondon(date, "do MMM yyyy HH:mm");
}

/** "27th Nov 2026, 14:05" */
export function formatDateTimeComma(date: Date | string | number): string {
  return formatInLondon(date, "do MMM yyyy, HH:mm");
}

/** "Friday" */
export function formatWeekday(date: Date | string | number): string {
  return formatInLondon(date, "EEEE");
}

/** "Fri 11th" -- Overview's "Your week" box (B1), day column for anything other than today. */
export function formatShortWeekdayOrdinal(date: Date | string | number): string {
  return formatInLondon(date, "EEE do");
}

/** "Friday 27th November" */
export function formatWeekdayDate(date: Date | string | number): string {
  return formatInLondon(date, "EEEE do MMMM");
}

function londonDayKey(date: Date | string | number): string {
  return formatInLondon(date, "yyyy-MM-dd");
}

/**
 * date-fns' own isToday()/isYesterday() read the *system's* local timezone,
 * which is exactly the server-vs-browser mismatch causing the hydration
 * error this helper file exists to fix. These compare London calendar-date
 * strings instead, which formatInTimeZone computes the same way regardless
 * of which machine runs it.
 */
export function isTodayInLondon(date: Date | string | number): boolean {
  return londonDayKey(date) === londonDayKey(new Date());
}

export function isYesterdayInLondon(date: Date | string | number): boolean {
  const todayUtcMidnight = new Date(`${londonDayKey(new Date())}T00:00:00Z`);
  const yesterdayUtcMidnight = new Date(todayUtcMidnight.getTime() - 24 * 60 * 60 * 1000);
  return londonDayKey(date) === yesterdayUtcMidnight.toISOString().slice(0, 10);
}

/** True if the given date's London calendar day is strictly before today's -- i.e. overdue. */
export function isBeforeTodayInLondon(date: Date | string | number): boolean {
  return londonDayKey(date) < londonDayKey(new Date());
}

/**
 * True for a date strictly after today but within the next 6 days (so
 * "today" plus "this week" covers a rolling 7-day window) -- Round 9 bug 8:
 * the Tasks "To do" tab's Overdue/Today groups used to leave a task due
 * tomorrow with nowhere to show up until the separate Upcoming tab.
 */
export function isThisWeekInLondon(date: Date | string | number): boolean {
  const key = londonDayKey(date);
  const todayKey = londonDayKey(new Date());
  if (key <= todayKey) return false;
  const todayUtcMidnight = new Date(`${todayKey}T00:00:00Z`);
  const weekEndKey = londonDayKey(new Date(todayUtcMidnight.getTime() + 6 * 24 * 60 * 60 * 1000));
  return key <= weekEndKey;
}

/**
 * True for a date strictly after today but on or before the coming Sunday
 * (a real calendar-week boundary, not the rolling 6-day window
 * isThisWeekInLondon uses) -- Round 11 Pack B item 2's Tasks page "This
 * week" group is "tomorrow through the coming Sunday", on purpose a
 * different, shorter definition near a Sunday than the Overview's own
 * "Interviews this week" figure, which isThisWeekInLondon still serves.
 */
export function isTomorrowThroughComingSundayInLondon(date: Date | string | number): boolean {
  const key = londonDayKey(date);
  const todayKey = londonDayKey(new Date());
  if (key <= todayKey) return false;
  const comingSunday = new Date(startOfWeekInLondon(new Date()).getTime() + 7 * 24 * 60 * 60 * 1000);
  return key <= londonDayKey(comingSunday);
}

/** Midnight today, as a UTC instant -- safe to use directly in a Prisma date filter. */
export function startOfTodayInLondon(): Date {
  return fromZonedTime(`${londonDayKey(new Date())} 00:00:00`, LONDON);
}

export function endOfTodayInLondon(): Date {
  return new Date(startOfTodayInLondon().getTime() + 24 * 60 * 60 * 1000);
}

/**
 * Round 8 fixes #2: builds the correct UTC instant for a London wall-clock
 * date + time, e.g. ("2026-12-02", "10:30") -- `new Date(\`${d}T${t}\`)`
 * parses as the *executing machine's* local time, not London's, which is
 * how the Add call notes dialog ended up saving a different hour than the
 * one typed whenever the browser or server wasn't itself on UK time.
 */
export function londonDateTimeToUtc(dateStr: string, timeStr: string): Date {
  return fromZonedTime(`${dateStr} ${timeStr || "00:00"}:00`, LONDON);
}

/** Midnight on 1 Jan of the given date's London year, as a UTC instant -- safe for a Prisma date filter. */
export function startOfYearInLondon(date: Date | string | number = new Date()): Date {
  const year = formatInLondon(date, "yyyy");
  return fromZonedTime(`${year}-01-01 00:00:00`, LONDON);
}

/** The current hour (0-23) in UK time, for time-of-day greetings etc. -- not the executing machine's own local hour. */
export function currentHourInLondon(): number {
  return Number(formatInLondon(new Date(), "H"));
}

/** "Today, 11:20" / "Yesterday, 16:02" / "24th Nov, 15:02" -- the Audit tab's "When" column (screen 17). */
export function formatAuditWhen(date: Date | string | number): string {
  if (isTodayInLondon(date)) return `Today, ${formatTime(date)}`;
  if (isYesterdayInLondon(date)) return `Yesterday, ${formatTime(date)}`;
  return formatInLondon(date, "do MMM, HH:mm");
}

/** "Today" / "Yesterday" / "3 days ago" / falls back to "27 Nov" past a week -- R6 screen 01 "With us" card's "Last contact". */
export function formatRelativeShort(date: Date | string | number): string {
  if (isTodayInLondon(date)) return "Today";
  if (isYesterdayInLondon(date)) return "Yesterday";
  const days = Math.round((startOfTodayInLondon().getTime() - fromZonedTime(`${londonDayKey(date)} 00:00:00`, LONDON).getTime()) / (24 * 60 * 60 * 1000));
  if (days > 0 && days < 7) return `${days} days ago`;
  return formatShortDate(date);
}

/** "Today, 11:42" / "Mon 7th Dec" (within the last week) / "24th Nov" (older) -- Round 11 Pack C2 E3 email thread list date column. */
export function formatEmailListDate(date: Date | string | number): string {
  if (isTodayInLondon(date)) return `Today, ${formatTime(date)}`;
  const days = Math.round((startOfTodayInLondon().getTime() - fromZonedTime(`${londonDayKey(date)} 00:00:00`, LONDON).getTime()) / (24 * 60 * 60 * 1000));
  if (days > 0 && days < 7) return formatInLondon(date, "EEE do MMM");
  return formatInLondon(date, "do MMM");
}

/**
 * Round 6 U3: date-fns renders anything under a second old as "0 seconds" (or
 * "0 seconds ago" with addSuffix) -- technically correct right after a record
 * is created, but reads like a lie. Every relative-time display in the app
 * should go through these two instead of calling date-fns directly, so this
 * is fixed once at the source rather than wherever it happens to show up
 * next (invite timestamps, last signed in, password changed, etc).
 */
function justNow(value: string): string {
  return /^0 seconds( ago)?$/.test(value) ? "just now" : value;
}

/** "3 days ago" / "just now" -- date-fns formatDistanceToNowStrict, zero-second case fixed. */
export function formatRelativeToNowStrict(date: Date | string | number, options?: { addSuffix?: boolean }): string {
  return justNow(dfFormatDistanceToNowStrict(date, options));
}

/** "about 3 hours ago" / "just now" -- date-fns formatDistanceToNow, zero-second case fixed. */
export function formatRelativeToNow(date: Date | string | number, options?: { addSuffix?: boolean }): string {
  return justNow(dfFormatDistanceToNow(date, options));
}

/** Midnight on the Sunday that starts the given date's London week, as a UTC instant. */
export function startOfWeekInLondon(date: Date | string | number = new Date()): Date {
  const isoDay = Number(formatInLondon(date, "i")); // Mon=1 ... Sun=7
  const daysSinceSunday = isoDay % 7; // Sun=0, Mon=1, ... Sat=6
  const startOfThatDay = fromZonedTime(`${londonDayKey(date)} 00:00:00`, LONDON);
  return new Date(startOfThatDay.getTime() - daysSinceSunday * 24 * 60 * 60 * 1000);
}
