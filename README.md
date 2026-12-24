# Debt Tracker

Personal, phone-first tracker for all my loans: outstanding balances, EMIs, time to close each loan, and an overall debt-free date using the **snowball** method (extra money goes to the smallest balance first; freed-up EMIs roll into the next loan).

- **EMIs this month:** set a due day on a loan to see what's due or overdue, and log an EMI in one tap.
- **Lump-sum calculator** (Plan tab): compare which loan to put extra cash on.
- **Progress tab:** real balance vs. the saved plan, interest paid, and loans closed.

Data is stored in the browser (localStorage). Signing in with Google on the **Backup** tab also syncs it to a private Firestore document; publish `firestore.rules` in the Firebase console. You can also export/restore a JSON file there.

## Run locally

```
npm install
npx ng serve --host 0.0.0.0
```

Open `http://localhost:4200`, or `http://<PC-IP>:4200` from a phone on the same Wi-Fi.

## Deploy

Every push to `main` builds and deploys to GitHub Pages via `.github/workflows/deploy.yml`.
