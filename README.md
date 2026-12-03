# Bilal Finance

[![GitHub repository](https://img.shields.io/badge/GitHub-Touati--bilal%2FBilal--Finance-181717?logo=github)](https://github.com/Touati-bilal/Bilal-Finance)
[![Live app on Vercel](https://img.shields.io/badge/Vercel-Live-000000?logo=vercel)](https://bilal-finance.vercel.app)
[![Tests](https://img.shields.io/badge/tests-34%20passing-10b981)](https://github.com/Touati-bilal/Bilal-Finance/blob/main/src/lib/finance.test.ts)

A private, multi-device personal finance app for tracking every dirham from **December 2026** onward. Built with React + TypeScript + Vite + Tailwind CSS, with Supabase authentication and PostgreSQL persistence. The app stays usable offline and syncs each change to your own cloud account.

## Features

- **Accounts & sync** — email/password sign-up, sign-in, password reset and persistent sessions. Every financial record is stored in Supabase and protected by Row Level Security, so the same data appears on your phone and computer. The app still keeps a local copy for offline use.
- **Dashboard** — main balance, income, expenses, savings, debt payments, accumulated savings, remaining debt, charts, budget progress and previous-month comparison.
- **Transactions** — expense / income / savings deposit / debt payment, with categories, dates, notes, edit, delete, search and filters. Quick-add from anywhere.
- **Monthly finance** — every month from December 2026 has its own salary, budget, savings target, notes, best decisions and mistakes. Historical months are never overwritten.
- **Debts & Credits** — balances derived from individual payments, progress, payoff forecast, creditor, dates and full payment history. PC Credit is preloaded at 6,300 MAD with a 1,600 MAD/month plan from January 2027 (editable).
- **Savings** — monthly target (1,000 MAD after the PC credit phase), accumulated savings that never reset, goals and deposit history.
- **Budget** — planned values (ChatGPT 70, Abolmo 50, Spotify 23, Mimi 150, Club/Gym 150, Bus 75, Kaffe 150, Capsole 100 = 768 MAD; savings target 1,000 MAD; expected personal money 432 MAD) compared against actual spending by category. Fully editable per month and as defaults.
- **Reports & charts** — spending trend, category breakdown, savings growth, debt reduction, income vs expenses, budget vs actual.
- **Groq Financial Analyst** — on-demand report with 10 sections, score out of 100 and honest recommendations. Runs on `openai/gpt-oss-120b` through a secure server route and only sends your data when you click **Analyze**.
- **Settings** — salary, currency (MAD), categories, default budgets, in-app Groq key management (save, show/hide, test, clear), JSON export/import, cloud sync controls and reset with typed confirmation.

## Key calculation rules

- `Remaining balance = income − expenses − savings − debt payments`.
- Debt payments and savings deposits are **separate transaction types**, so they are never counted as expenses.
- Debt remaining = starting balance − linked recorded payments. No hidden offsets or duplicate counting.
- Accumulated savings = every savings deposit ever recorded, independent of the selected month.
- Planned amounts are always labelled and stored separately from actual transactions.

## Run locally

```bash
npm install
npm run dev
```

Create a `.env.local` file with the Supabase project URL and **publishable** key:

```bash
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Open `http://localhost:5173`. For a production build:

```bash
npm run build
npm run preview
```

Run calculation tests:

```bash
npm test
```

## Database

Supabase migrations live in `supabase/migrations/`. All Bilal Finance objects are prefixed `bf_` and protected by RLS:

- `bf_profiles`, `bf_settings` — one row per user. The Groq API key is never stored in the database, a financial table or browser localStorage.
- `bf_transactions` — the single financial ledger (`type = income | expense | savings | debt_payment`), with `source_id` as the stable client id.
- `bf_months`, `bf_debts`, `bf_goals`, `bf_reports`, `bf_categories`.
- Typed views `bf_income_records`, `bf_expense_records`, `bf_debt_repayments`, `bf_savings_contributions` read from the ledger.

Each record uses a client-generated `source_id`, and unique constraints such as `(user_id, source_id)` make repeated imports idempotent — no duplicate records.

## Install on your phone (PWA)

Bilal Finance is an installable Progressive Web App, designed phone-first with a bottom navigation bar and large touch targets.

- **Android / Chrome**: open the deployed site, tap the browser menu, then **Install app** / **Add to Home screen**.
- **iPhone / Safari**: open the site, tap **Share**, then **Add to Home Screen**.
- The home-screen icon, splash screen and standalone window all use the official Bilal Finance emerald wallet logo (`public/assets/bilal-finance-logo.png`).
- After the first online load, the app shell, icons, styles and scripts are cached by a service worker (`public/sw.js`). Pages open offline; changes made offline are saved locally and synced when the connection returns.
- Groq analysis needs an internet connection.

Brand assets: the source logo is `public/assets/bilal-finance-logo.png`, with optimized variants at `public/assets/logo.png`, `public/favicon.ico`, `public/icons/icon-192.png`, `public/icons/icon-512.png` and `public/icons/icon-maskable-512.png`.

## Deploy

- **Live app**: https://bilal-finance.vercel.app
- **Source**: https://github.com/Touati-bilal/Bilal-Finance
- **Vercel** — import the GitHub repository. Framework: Vite. Build: `npm run build`. Output: `dist`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the Vercel project (Production, Preview and Development). `GROQ_API_KEY` is an optional server-only fallback; users can instead enter their own key in **Settings → AI configuration**. Production deploys are triggered from `main`.

## Privacy & backups

- Financial records are stored in your own Supabase account and protected by RLS; only the publishable key is shipped to the browser.
- The Groq key entered in the app is stored only in a Secure, HttpOnly, SameSite=Strict session cookie scoped to `/api`. It is never shipped in the frontend bundle, written to Supabase or localStorage, placed in a URL, or committed to Git. The server keeps no copy. An optional deployment-wide `GROQ_API_KEY` can be used as a fallback.
- The session cookie normally clears when the browser session ends. Because there is no encrypted server-side secret store, the key does not sync between devices; enter it once per browser session on each device. This limitation is shown in Settings rather than presented as secure persistent storage.
- Export a JSON backup from **Settings → Backup & recovery** regularly. If you sign in on a new device, the cloud copy is loaded; any real local records already on that device are kept as a backup you can merge from Settings.

## Groq AI

Bilal Finance uses Groq through its OpenAI-compatible chat completions endpoint with the exact model id `openai/gpt-oss-120b`. There is no automatic model fallback: if Groq or this model fails, the Analyst page shows the error and keeps the previous report.

1. Create a key at https://console.groq.com/keys.
2. Open **Settings → AI configuration**, paste the key and click **Save key**.
3. Click **Test connection**. The status becomes **Connected** when Groq accepts the key and the fixed model.
4. Optionally click **Clear key** to remove the session key.

The key is sent over HTTPS to `api/groq-key.js`, kept in a Secure, HttpOnly session cookie, and used by `api/analyze.js` only when you press **Analyze**. It is never written to Supabase, localStorage, URLs or logs. Deployment owners can still set `GROQ_API_KEY` as an optional server-wide fallback for users who have not entered a session key.
