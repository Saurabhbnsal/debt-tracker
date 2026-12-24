/** Date helpers. All use the phone's local date, never UTC (UTC is still "yesterday" in India until 5:30 am). */

const pad = (n: number) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' */
export const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** 'YYYY-MM' */
export const isoMonth = (d = new Date()) => isoDate(d).slice(0, 7);

/** Months since year 0, so months can be compared and subtracted. */
export function monthIndex(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  return y * 12 + m - 1;
}

export const addMonths = (ym: string, n: number): string => {
  const i = monthIndex(ym) + n;
  return `${Math.floor(i / 12)}-${pad((i % 12) + 1)}`;
};

export const monthsBetween = (from: string, to: string) => monthIndex(to) - monthIndex(from);

/** The due date in a month; day 31 falls back to the last day of shorter months. */
export function dueDateIn(ym: string, day: number): string {
  const [y, m] = ym.split('-').map(Number);
  return `${ym}-${pad(Math.min(day, new Date(y, m, 0).getDate()))}`;
}

const toUtc = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
/** Whole days from one date to another; negative if `to` is earlier. */
export const daysBetween = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / 86_400_000);

export function dayLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function ymLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}
