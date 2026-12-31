# Debt Tracker: project summary

Read this first. The owner usually deletes the chat after each session, so this file is the only memory between sessions.
**At the end of every session, update "Status", "Decisions" and "Ideas" below and commit the file.**

This repo is public. Never put real loan names, balances, income or backup files in it.

## Goal

Become the owner's overall wealth tracker and money helper. For now the focus is deliberately narrow: **getting debt free**. Prefer features that help close loans sooner; investments and net worth come later.

## Status (1 Jan 2027)

Working and building cleanly. No automated tests yet.

- **Home:** debt-free date, % repaid, EMIs due this month (tick one, or log all with undo), month-by-month balance bars (actual, then expected), next loan to close, ahead/behind plan
- **Loans:** add/edit loans, log EMIs and prepayments, undo payments, closed loans, message when a loan closes
- **Plan:** monthly budget, snowball plan, pay-more slider, lump-sum comparison, payoff order, comparison with EMIs-only and highest-rate-first
- **Progress:** actual vs saved plan, totals, April–March yearly summary, closed loans, month-by-month table
- **Milestones:** 25/50/75/100% repaid with dates and expected months, interest saved by prepayments, a message when one is reached, and the next one on Home
- **Monthly check-in:** a Home card each month until done; log missed EMIs, match lender balances, review last month, set the extra. Past ones are listed on Progress
- **Wealth tab** (branch `wealth`, waiting for the owner's OK to merge into `main` and go live). Values are typed in by hand; there is no bank linking.
  - Net worth: assets minus loans, with a monthly chart. The check-in has a step to update asset values
  - Investments: value, gain, monthly amount, split by type
  - After debt: what the EMIs could grow to, with a choice of where a closed loan's EMI goes
  - Retirement: amount needed, whether on course, earliest age
- **Backup:** Google sign-in with cloud sync, JSON download/restore

## Decisions

- Snowball (smallest balance first) is the chosen method. Highest-rate-first is shown for reference only.
- Phone-first, dark theme only, rupees with Indian formatting, plain language.
- A closed loan's EMI stays in the monthly budget and rolls into the next loan.
- Milestones are worked out from loans and payments, not saved, so undo and old backups just work.
- The balance shows in two places on purpose: bars on Home for motivation, actual vs plan line on Progress for detail.
- The check-in asks for lender balances every month. Corrections are dated to the end of last month, so that month's review is right.
- One combined net worth, not split by person. The owner was asked about household tracking and hasn't answered.
- The After debt choice (next loan, half, invest) only feeds the wealth estimates. The Plan tab stays snowball.
- Long-range estimates are rounded to lakh/crore, and always described as estimates, not advice.
- All data stays on the device unless the user signs in to sync.

## Ideas (suggested 1 Jan 2027, none agreed or started)

1. Extra payment as a tick on Home, next to the EMIs, logged as a prepayment on the smallest loan
2. Safe-to-pay-extra: income minus essentials, EMIs and a small emergency buffer; feeds the check-in's last step
3. Loan closure checklist: no-dues certificate, stop auto-debit, credit report, release of security
4. Yearly step-up: raise the monthly amount by a % each year, and see the new debt-free date
5. Expected bonuses: add future lump sums with a month, and include them in the plan
6. Interest per day: what the debt costs daily, falling as balances fall
7. "Should I take this on?": how a new EMI or purchase moves the debt-free date
8. EMI reminders through a phone calendar export
9. Floating-rate changes, with the effect on tenure and interest
10. Prepayment charges and lock-ins per loan, used in the lump-sum results
11. Balance transfer/refinance calculator, including fees
12. Credit cards and money borrowed from family or friends
13. Emergency fund: a target in months of essentials (goes with 2)
14. Goals: home, education or travel, with an amount, a date and the monthly saving needed
15. Insurance cover and renewal dates
16. Prepay or invest comparison for a single amount

Also worth doing: tests for `finance.ts`, `due.ts`, `history.ts`, `backup.ts` and `sync.ts`.

## Code map (`src/app`)

Angular 22 standalone components with signals and inline templates. No router in use; `ui.ts` holds the current tab. Global styles are in `src/styles.scss`.

- `models.ts`: saved data shapes
- `store.ts`: all saved data and every change to it; localStorage key `debt-tracker:v1`
- `finance.ts`: EMI maths, `simulate()` payoff engine, lump-sum comparison, rupee formatting
- `due.ts`, `dates.ts`: which EMI is due; local-date helpers
- `history.ts`: rebuilds past balances by rewinding payments and adjustments
- `milestones.ts`, `milestone-card.ts`: milestone and interest-saved maths; their card on Progress
- `review.ts`, `check-in.ts`: check-in rules; its four-step screen
- `wealth-maths.ts`: net worth history, EMI-to-investment projection, retirement maths, starting guesses
- `wealth.ts` (tab and net worth), `asset-form.ts`, `investments.ts`, `after-debt.ts`, `retirement.ts`: Wealth screens
- `backup.ts`: `parseBackup()` checks both backup files and synced data
- `sync.ts`, `cloud.ts`, `firebase-config.ts`: sync rules, Firebase access, public web config
- Screens: `home`, `balance-chart`, `due-card`, `loans`, `loan-form`, `plan`, `pay-more`, `lump-sum`, `progress`, `yearly`, `sync-card`

## Take care

- Real data is in use. Saved data and old backups must keep loading: make new fields optional, and check them in `parseBackup()`.
- Sync stores the whole data set as one JSON string in `users/{uid}`, with a revision number. If both sides changed, the user chooses; never overwrite silently.
- Don't add new keys to `empty()` or `upgrade()` lightly: the saved text changes, so every synced device looks edited and may ask the user to choose a copy. Prefer optional fields written on first use, like `checkIns` and `wealth`.
- While a form or the check-in is open, `ui.busy()` stops sync from replacing data under it.
- `firestore.rules` is not deployed by CI. Changes must be published by hand in the Firebase console.
- Use the helpers in `dates.ts`, not UTC dates, which are a day behind in India until 5:30 am.
- Editing a balance by hand must record an `Adjustment`, or history goes wrong. `saveLoan()` does this.

## Commands and deploy

- `npm ci`, then `npx ng serve` to run or `npx ng build` to check
- Every push to `main` deploys the live site on GitHub Pages. Ask the owner before pushing app changes.
- For documentation-only commits, put `[skip ci]` in the message so nothing is deployed.
