# DataLens AI — Next.js Frontend

Executive analytics & BI web interface built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, and **Recharts**.

## Workspace Routes

- `/` — **Home**: Auto-bootstrapped Guest Workspace hero, quick sample loader, dataset uploader, KPIs, and launcher cards.
- `/chart` — **Chart Studio**: Interactive Bar, Line, Area, Donut, Scatter & Histogram builder with PNG/CSV/JSON exports.
- `/powerbi` — **Power BI Dashboard**: Category & date range slicers, scorecard KPIs, 2×2 visuals, top performers, and Power BI `.zip` pack export.
- `/analytics` — **Analysis & EDA**: Statistical summary, AutoML Ridge + K-Means pipeline, Pearson correlation heatmap, SciPy hypothesis tests, forecasting, executive insights, and DuckDB SQL console.
- `/reports` — **Reports & Export**: Executive PDF, Excel `.xlsx`, Power BI Pack `.zip`, CSV downloads, version history, and job queue monitor.
- `/others` — **Others Hub**: Quick access to `/analyst`, `/cleaning`, `/datasets`, and `/account`.
- `/help` & `/settings` — Pinned at top-left across both header and sidebar.

## Local Run

```powershell
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm install
npm run dev
```

## Verification

```powershell
npm run lint
npm test
npm run build
```
