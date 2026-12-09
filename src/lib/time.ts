/**
 * Timezone-safe helpers so IST (Asia/Kolkata) clock rules like 08:30 Check-in
 * and 16:30 Minimum Checkout evaluate accurately even on UTC cloud servers.
 */
export function getLocalDateAndTime(
  dateObj: Date = new Date(),
  timeZone: string = "Asia/Kolkata"
): {
  dateStr: string; // "YYYY-MM-DD"
  timeStr: string; // "HH:MM" (24h)
  minutesSinceMidnight: number;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(dateObj);

  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const year = get("year");
  const month = get("month");
  const day = get("day");
  let hour = get("hour");
  if (hour === "24") hour = "00";
  const minute = get("minute");

  const dateStr = `${year}-${month}-${day}`;
  const timeStr = `${hour}:${minute}`;
  const minutesSinceMidnight = Number(hour) * 60 + Number(minute);

  return { dateStr, timeStr, minutesSinceMidnight };
}

export function parseHhMmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((v) => Number(v) || 0);
  return h * 60 + m;
}

export function formatMinutesToDuration(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
}

export function formatHhMm12Hour(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr) || 0;
  const m = Number(mStr) || 0;
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hour12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${period}`;
}

export function addMinutesToHhMm(minutesFromMidnight: number): string {
  const wrapped = ((Math.round(minutesFromMidnight) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Evaluates the exact Dual-Condition Regular Checkout Rule:
 * 1. Net Worked Minutes = (Elapsed Minutes - Total Break Minutes) >= requiredNetMinutes (e.g. 420m = 7h)
 * 2. Current Clock Time >= minCheckoutTime (e.g. 16:30 = 04:30 PM)
 */
export function evaluateCheckoutEligibility(params: {
  checkInTime: Date;
  now?: Date;
  totalBreakMinutes: number;
  hasActiveBreak: boolean;
  requiredNetMinutes: number;
  minCheckoutTime: string;
  timeZone?: string;
}) {
  const now = params.now ?? new Date();
  const tz = params.timeZone ?? "Asia/Kolkata";
  const elapsedMinutes = Math.max(
    0,
    Math.floor((now.getTime() - params.checkInTime.getTime()) / 60000)
  );
  const netWorkedMinutes = Math.max(0, elapsedMinutes - params.totalBreakMinutes);
  const remainingNetWorkMinutes = Math.max(0, params.requiredNetMinutes - netWorkedMinutes);

  const { minutesSinceMidnight: nowClockMins } = getLocalDateAndTime(now, tz);
  const minCheckoutClockMins = parseHhMmToMinutes(params.minCheckoutTime);
  const remainingUntilMinClockMinutes = Math.max(0, minCheckoutClockMins - nowClockMins);

  const waitMinutes = Math.max(remainingNetWorkMinutes, remainingUntilMinClockMinutes);
  const earliestUnlockHhMm = addMinutesToHhMm(nowClockMins + waitMinutes);

  const netWorkMet = netWorkedMinutes >= params.requiredNetMinutes;
  const minClockMet = nowClockMins >= minCheckoutClockMins;
  const canRegularCheckout = !params.hasActiveBreak && netWorkMet && minClockMet;

  return {
    elapsedMinutes,
    netWorkedMinutes,
    remainingNetWorkMinutes,
    remainingUntilMinClockMinutes,
    waitMinutes,
    earliestUnlockHhMm,
    earliestUnlock12h: formatHhMm12Hour(earliestUnlockHhMm),
    netWorkMet,
    minClockMet,
    canRegularCheckout,
  };
}
