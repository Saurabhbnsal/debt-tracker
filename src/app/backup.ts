import type { AppData, Loan, Payment, Wealth } from './models';

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isAmount = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const isText = (x: unknown) => typeof x === 'string' && x !== '';

const KINDS = ['equity', 'debt', 'gold', 'cash', 'property', 'other'];
const PLAN_NUMBERS = ['returnPct', 'laterReturnPct', 'inflationPct', 'birthYear', 'retireAge', 'liveTo', 'spend', 'investMonthly', 'years'];

function parseWealth(w: unknown): Wealth | null {
  if (w === undefined || w === null) return null;
  if (!isObj(w) || !Array.isArray(w['assets'])) throw new Error('The wealth details in this backup are damaged.');
  const ids = new Set<unknown>();
  w['assets'].forEach((a: unknown, i) => {
    const ok =
      isObj(a) &&
      isText(a['id']) &&
      !ids.has(a['id']) &&
      typeof a['name'] === 'string' &&
      KINDS.includes(String(a['kind'])) &&
      isAmount(a['value']) &&
      isAmount(a['monthly']) &&
      (a['invested'] === null || isAmount(a['invested'])) &&
      typeof a['retire'] === 'boolean' &&
      /^\d{4}-\d{2}-\d{2}$/.test(String(a['updatedOn']));
    if (!ok) throw new Error(`Asset ${i + 1} in this backup is incomplete or damaged.`);
    ids.add((a as Record<string, unknown>)['id']);
  });
  const history = Array.isArray(w['history']) ? w['history'] : [];
  // Drop any estimate that can't be used; the app falls back to its starting guess.
  const plan = Object.entries(isObj(w['plan']) ? w['plan'] : {}).filter(
    ([k, v]) =>
      (PLAN_NUMBERS.includes(k) && isAmount(v)) ||
      (k === 'investMonthly' && v === null) ||
      (k === 'freed' && ['loans', 'split', 'invest'].includes(String(v))),
  );
  return {
    assets: w['assets'],
    history: history.filter((p) => isObj(p) && /^\d{4}-\d{2}$/.test(String(p['month'])) && isAmount(p['assets'])),
    plan: Object.fromEntries(plan),
  };
}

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
  const wealth = parseWealth(d['wealth']);
  const { checkIns: _, wealth: __, ...rest } = d;

  // Plan history is optional; drop it if unusable, and the app rebuilds it.
  const b = d['baseline'];
  const baselineOk =
    isObj(b) && isText(b['month']) && Array.isArray(b['balances']) && b['balances'].every(isAmount) && Array.isArray(b['loanIds']);
  return {
    ...rest,
    ...(checkIns ? { checkIns: checkIns as unknown as AppData['checkIns'] } : {}),
    ...(wealth ? { wealth } : {}),
    loans: loans as Loan[],
    payments: payments as Payment[],
    monthlyBudget: budget as number | null,
    adjustments: Array.isArray(d['adjustments']) ? d['adjustments'] : [],
    baseline: baselineOk ? (b as unknown as AppData['baseline']) : null,
  };
}
