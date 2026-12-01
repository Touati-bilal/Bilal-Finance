# Bilal Finance

[![GitHub repository](https://img.shields.io/badge/GitHub-Touati--bilal%2FBilal--Finance-181717?logo=github)](https://github.com/Touati-bilal/Bilal-Finance)
[![Live app on Vercel](https://img.shields.io/badge/Vercel-Live-000000?logo=vercel)](https://bilal-finance.vercel.app)
[![Tests](https://img.shields.io/badge/tests-9%20passing-10b981)](https://github.com/Touati-bilal/Bilal-Finance/blob/main/src/lib/finance.test.ts)

A private, local-only personal finance app for tracking every dirham from **December 2026** onward. Built with React + TypeScript + Vite + Tailwind CSS. No backend, no account, no database, no paid infrastructure — all records live in your browser's `localStorage`.

## Features

- **Dashboard** — main balance, income, expenses, savings, debt payments, accumulated savings, remaining debt, charts, budget progress and previous-month comparison.
- **Transactions** — expense / income / savings deposit / debt payment, with categories, dates, notes, edit, delete, search and filters. Quick-add from anywhere.
- **Monthly finance** — every month from December 2026 has its own salary, budget, savings target, notes, best decisions and mistakes. Historical months are never overwritten.
- **Debts & Credits** — balances derived from individual payments, progress, payoff forecast, creditor, dates and full payment history. PC Credit is preloaded at 6,300 MAD with a 1,600 MAD/month plan from January 2027 (editable).
- **Savings** — monthly target (1,000 MAD after the PC credit phase), accumulated savings that never reset, goals and deposit history.
- **Budget** — planned values (ChatGPT 70, Abolmo 50, Spotify 23, Mimi 150, Club/Gym 150, Bus 75, Kaffe 150, Capsole 100 = 768 MAD; savings target 1,000 MAD; expected personal money 432 MAD) compared against actual spending by category. Fully editable per month and as defaults.
- **Reports & charts** — spending trend, category breakdown, savings growth, debt reduction, income vs expenses, budget vs actual.
- **AI Financial Analyst** — on-demand Gemini report with 10 sections, score out of 100 and honest recommendations. Only sends your data when you click **Analyze**.
- **Settings** — salary, currency (MAD), categories, default budgets, Gemini API key (local or session storage), JSON export/import, reset with typed confirmation.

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

Open `http://localhost:5173`. For a production build:

```bash
npm run build
npm run preview
```

Run calculation tests:

```bash
npm test
```

## Install on your phone (PWA)

Bilal Finance is an installable Progressive Web App, designed phone-first with a bottom navigation bar, large touch targets and an offline app shell.

- **Android / Chrome**: open the deployed site, tap the browser menu, then **Install app** / **Add to Home screen**.
- **iPhone / Safari**: open the site, tap **Share**, then **Add to Home Screen**.
- The home-screen icon, splash screen and standalone window all use the official Bilal Finance emerald wallet logo (`public/assets/bilal-finance-logo.png`).
- After the first online load, the app shell, icons, styles and scripts are cached by a service worker (`public/sw.js`). The app opens and works offline; all financial data is stored locally in `localStorage`.
- Gemini AI analysis needs an internet connection. All other pages and records work offline.

Brand assets: the source logo is `public/assets/bilal-finance-logo.png`, with optimized variants at `public/assets/logo.png`, `public/favicon.ico`, `public/icons/icon-192.png`, `public/icons/icon-512.png` and `public/icons/icon-maskable-512.png`.

## Deploy

- **Live app**: https://bilal-finance.vercel.app
- **Source**: https://github.com/Touati-bilal/Bilal-Finance
- **Vercel** — import the GitHub repository. Framework: Vite. Build: `npm run build`. Output: `dist`. `vercel.json` is included. Production deploys are triggered from `main`.
- **GitHub Pages** — the included `.github/workflows/deploy.yml` builds and publishes `dist` on every push to `main`. Enable Pages → **GitHub Actions** as the source. Routing uses hashes, so no server rewrite is needed.

## Privacy & backups

- Your financial data never leaves the browser unless you export it or explicitly click **Analyze**.
- Your Gemini key is stored only in this browser (local or session storage). It is never in source code or committed to Git. A frontend-only app cannot fully hide a key from someone inspecting the browser — use a restricted key and remove it when you want.
- Export a JSON backup from **Settings → Backup & recovery** regularly. Clearing site data or changing browsers removes local records; import a backup to restore them.

## Gemini models

The default model is `gemini-3.8-flash` (a currently supported Gemini API model). Settings also offers `gemini-3.5-flash-lite`, `gemini-4-argon` and a custom model ID field, so you can switch without editing code.
