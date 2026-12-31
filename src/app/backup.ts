import type { AppData, Loan, Payment } from './models';

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isAmount = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const isText = (x: unknown) => typeof x === 'string' && x !== '';

/** Read a backup file, or throw a readable error. Works for files from older versions too. */
export function parseBackup(text: string): Partial<AppData> & { loans: Loan[]; payments: Payment[] } {
  let d: unknown;
  try {
    d = JSON.parse(text);
  } catch {
    throw new Error('This file is damaged or isn’t a backup file.');
  }
  if (!isObj(d) || !Array.isArray(d['loans'])) throw new Error('This isn’t a Debt Tracker backup file.');

  const loans = d['loans'] as unknown[];
  const ids = new Set<unknown>();
  loans.forEach((l, i) => {
    const ok =
      isObj(l) &&
      isText(l['id']) &&
      !ids.has(l['id']) &&
      typeof l['name'] === 'string' &&
      ['principal', 'annualRate', 'emi', 'outstanding'].every((k) => isAmount(l[k]));
    if (!ok) throw new Error(`Loan ${i + 1} in this backup is incomplete or damaged.`);
    ids.add((l as Record<string, unknown>)['id']);
  });

  const payments = d['payments'] ?? [];
  if (!Array.isArray(payments)) throw new Error('The payments in this backup are damaged.');
  payments.forEach((p: unknown, i) => {
    const ok =
      isObj(p) &&
      isText(p['id']) &&
      ids.has(p['loanId']) &&
      typeof p['date'] === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(p['date']) &&
      ['amount', 'interest', 'principal'].every((k) => isAmount(p[k]));
    if (!ok) throw new Error(`Payment ${i + 1} in this backup is incomplete or damaged.`);
  });

  const budget = d['monthlyBudget'] ?? null;
  if (budget !== null && !isAmount(budget)) throw new Error('The monthly budget in this backup is damaged.');

  // Optional too; only added when present, so older data stays exactly the same.
  const checkIns = Array.isArray(d['checkIns'])
    ? d['checkIns'].filter(
        (c) => isObj(c) && /^\d{4}-\d{2}$/.test(String(c['month'])) && isText(c['date']) && isAmount(c['outstanding']) && isAmount(c['extra']),
      )
    : null;
  const { checkIns: _, ...rest } = d;

  // Plan history is optional; drop it if unusable, and the app rebuilds it.
  const b = d['baseline'];
  const baselineOk =
    isObj(b) && isText(b['month']) && Array.isArray(b['balances']) && b['balances'].every(isAmount) && Array.isArray(b['loanIds']);
  return {
    ...rest,
    ...(checkIns ? { checkIns: checkIns as unknown as AppData['checkIns'] } : {}),
    loans: loans as Loan[],
    payments: payments as Payment[],
    monthlyBudget: budget as number | null,
    adjustments: Array.isArray(d['adjustments']) ? d['adjustments'] : [],
    baseline: baselineOk ? (b as unknown as AppData['baseline']) : null,
  };
}
