/**
 * End date of a warranty that runs `months` from `start`, in calendar months (UTC).
 * A start day the target month does not have (31 Jan + 1 month) ends on that month's last day.
 */
export function warrantyEndDate(start: Date, months: number): Date {
  const y = start.getUTCFullYear();
  const m = start.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const end = new Date(start.getTime());
  end.setUTCDate(1);
  end.setUTCFullYear(y, m, Math.min(start.getUTCDate(), lastDay));
  return end;
}

/** True while the warranty is in force on `on` (the end date itself counts). */
export const warrantyActive = (endDate: Date, on = new Date()): boolean => endDate.getTime() >= on.getTime();
