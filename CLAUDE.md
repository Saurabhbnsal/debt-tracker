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
- **Backup:** Google sign-in with cloud sync, JSON download/restore

## Decisions

- Snowball (smallest balance first) is the chosen method. Highest-rate-first is shown for reference only.
- Phone-first, dark theme only, rupees with Indian formatting, plain language.
- A closed loan's EMI stays in the monthly budget and rolls into the next loan.
- Milestones are worked out from loans and payments, not saved, so undo and old backups just work.
- The balance shows in two places on purpose: bars on Home for motivation, actual vs plan line on Progress for detail.
- All data stays on the device unless the user signs in to sync.

## Ideas (suggested 1 Jan 2027, milestones built; the rest not started)

1. Safe-to-pay-extra: income minus essentials, EMIs and a small emergency buffer
2. "Should I take this on?": how a new EMI or purchase moves the debt-free date
3. Monthly check-in: match balances to lender statements, review the month, set next month's extra (owner asked how it would work; design proposed, not agreed)
4. EMI reminders through a phone calendar export
5. Floating-rate changes, with the effect on tenure and interest
6. Prepayment charges and lock-ins per loan, used in the lump-sum results
7. Balance transfer/refinance calculator, including fees
8. Credit cards and money borrowed from family or friends
9. Later: net worth, and a plan for investing the EMIs once debt free

Also worth doing: tests for `finance.ts`, `due.ts`, `history.ts`, `backup.ts` and `sync.ts`.

## Code map (`src/app`)

Angular 22 standalone components with signals and inline templates. No router in use; `ui.ts` holds the current tab. Global styles are in `src/styles.scss`.

- `models.ts`: saved data shapes
- `store.ts`: all saved data and every change to it; localStorage key `debt-tracker:v1`
- `finance.ts`: EMI maths, `simulate()` payoff engine, lump-sum comparison, rupee formatting
- `due.ts`, `dates.ts`: which EMI is due; local-date helpers
- `history.ts`: rebuilds past balances by rewinding payments and adjustments
- `milestones.ts`, `milestone-card.ts`: milestone and interest-saved maths; their card on Progress
- `backup.ts`: `parseBackup()` checks both backup files and synced data
- `sync.ts`, `cloud.ts`, `firebase-config.ts`: sync rules, Firebase access, public web config
- Screens: `home`, `balance-chart`, `due-card`, `loans`, `loan-form`, `plan`, `pay-more`, `lump-sum`, `progress`, `yearly`, `sync-card`

## Take care

- Real data is in use. Saved data and old backups must keep loading: make new fields optional, or give them defaults in `empty()`/`upgrade()` in `store.ts`, and check them in `parseBackup()`.
- Sync stores the whole data set as one JSON string in `users/{uid}`, with a revision number. If both sides changed, the user chooses; never overwrite silently.
- `firestore.rules` is not deployed by CI. Changes must be published by hand in the Firebase console.
- Use the helpers in `dates.ts`, not UTC dates, which are a day behind in India until 5:30 am.
- Editing a balance by hand must record an `Adjustment`, or history goes wrong. `saveLoan()` does this.

## Commands and deploy

- `npm ci`, then `npx ng serve` to run or `npx ng build` to check
- Every push to `main` deploys the live site on GitHub Pages. Ask the owner before pushing app changes.
- For documentation-only commits, put `[skip ci]` in the message so nothing is deployed.
