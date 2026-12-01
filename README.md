# MedStock Wise

AI-assisted hospital inventory management: demand forecasting, cost optimization (EOQ/reorder points), low-stock alerting, and role-based inventory tracking.

## Overview

MedStock Wise is a React/Supabase web app that tracks hospital inventory (equipment and consumables), predicts near-term demand for each item, flags items at risk of running out, and recommends order quantities. Predictions are served by a real trained LightGBM model via a separate FastAPI microservice, not a hardcoded formula.

**Full documentation:**
- [docs/research-paper.md](docs/research-paper.md) — the updated research paper (also as a formatted `.docx` in `docs/`)
- [docs/architecture.md](docs/architecture.md) — system design, data flow, why it's shaped this way
- [docs/api.md](docs/api.md) — Supabase edge function request/response contracts
- [docs/deployment.md](docs/deployment.md) — how to actually deploy this (Supabase, prediction API, frontend)
- [ml/README.md](ml/README.md) — the ML pipeline, including an honest look at what the data does and doesn't support
- [services/prediction-api/README.md](services/prediction-api/README.md) — running/deploying the model-serving microservice
- [docs/AUTH_SECURITY_IMPLEMENTATION.md](docs/AUTH_SECURITY_IMPLEMENTATION.md) — auth security measures (rate limiting, password history, RLS)
- [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md), [ACCESSIBILITY.md](ACCESSIBILITY.md), [MICROINTERACTIONS.md](MICROINTERACTIONS.md) — frontend design conventions

## Tech stack

| Layer | Tech |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui, React Query, React Router |
| Backend | Supabase (Postgres + Row-Level Security, Auth, Edge Functions on Deno) |
| ML | Python, LightGBM, scikit-learn, pandas |
| ML serving | FastAPI microservice, Docker |
| Testing | Vitest + Testing Library (frontend), pytest (ML pipeline) |
| CI | GitHub Actions |

## Project structure

```
medstock-wise/
├── src/                    # React app (routes in src/pages, shared UI in src/components)
├── supabase/
│   ├── functions/          # Deno edge functions (see docs/api.md)
│   └── migrations/         # Postgres schema + RLS policies, in order
├── ml/
│   ├── data/raw/           # Source datasets
│   ├── notebooks/          # Exploratory analysis
│   ├── train.py            # Reproducible training script -> ml/models/
│   └── tests/              # pytest: leakage checks, determinism
├── services/
│   └── prediction-api/     # FastAPI service that serves the trained model
├── docs/                   # Architecture, API, deployment, auth security docs
└── .github/workflows/      # CI
```

## Getting started

Prerequisites: Node.js 18+, npm, and (only if retraining/serving the model) Python 3.11+.

```bash
git clone <this-repo-url>
cd medstock-wise
npm install
cp .env.example .env   # fill in your Supabase project's URL + anon key
npm run dev
```

The app expects a Supabase project with the schema in `supabase/migrations/` applied (via `supabase db push` or the SQL editor) and the edge functions in `supabase/functions/` deployed (`supabase functions deploy`). See [docs/deployment.md](docs/deployment.md) for the full setup, including required secrets.

## Testing & verification

```bash
npm run lint             # ESLint
npx tsc --noEmit -p tsconfig.app.json   # Typecheck (strict mode)
npm test                 # Vitest unit tests
npm run build            # Production build

python3 -m pytest ml/                      # ML pipeline tests (no-leakage, determinism)
python3 -m pytest services/prediction-api/ # Serving logic (seasonality, restock rule, zero-shot onboarding)
python3 -m pytest supabase/tests/          # RLS policy invariants (replays every migration)
deno check supabase/functions/*/index.ts   # Edge function typecheck
```

All of the above run in CI on every push/PR to `main` (`.github/workflows/ci.yml`): 91 tests across Vitest (47), the ML pipeline (19), the prediction API (10) and the RLS policy checks (15), plus lint, strict typechecks and a production build.

## Multi-tenancy and security

Each hospital is a tenant; every hospital-scoped table carries `hospital_id`, and isolation is enforced in Postgres with Row-Level Security (43 policies):

- **Permissive policies** grant role-based access (nurse / inventory_manager / admin) within the caller's hospital.
- **A restrictive "Tenant isolation guard" on all 10 tenant tables** is ANDed with every permissive policy, so even a loosely written future policy cannot leak rows across hospitals.
- Global or sensitive tables (`model_registry`, `password_history`, `login_attempts`) are writable only by the service role.
- `supabase/tests/test_rls_policies.py` replays the migrations in CI and fails the build if the policy set drifts (count, a missing guard, RLS disabled on a table, a tenant table opened to everyone).

Edge functions use the service-role key (which bypasses RLS), so every query in them is explicitly filtered by the caller's `hospital_id`.

## ML pipeline (short version)

**Production model: `ml/train_global.py`.** One global LightGBM model trained on ~10.5k days of real pharmacy sales (5 drug categories, 2014-2019) joined with real weather. On a temporal holdout (last 20% of dates) it reaches **R² 0.71 and 37% WAPE** (`ml/models/global_metrics.json`). WAPE is used instead of MAPE because daily demand has many zero days.

**Why it works for a new hospital without retraining:** the features describe the item and its context (demand category, calendar, weather, recent usage) and contain no hospital or location identity. The model's seasonal behaviour is distilled into per-(category, climate) multiplier curves, and the item's own baseline usage sets the scale:

```
forecast demand over lead time = baseline usage/day x seasonal multiplier(category, climate, date) x lead time
restock                        = max(0, forecast demand + min_required - current stock)
```

Evidence: leave-one-category-out evaluation (the model beats a mean baseline on every unseen drug category) and a serving test that onboards hospitals of different size and climate against the same artifacts. Note there is no multi-hospital dataset, so generalisation across hospitals is shown by design and by unseen-category tests, not measured on other hospitals' data.

**Drift-triggered retraining.** Each prediction run monitors every item's usage against its captured baseline. When usage drifts past the configured threshold (15% by default), `run-predictions` raises a `data_drift` alert and fires a GitHub `repository_dispatch` that starts `.github/workflows/retrain.yml`. That workflow retrains, regenerates the seasonal curves, re-runs the ML tests as a gate, commits the new artifacts and redeploys the prediction API. One retrain per 24h across all hospitals (the model is global); it also runs weekly.

The original per-item model (`ml/train.py`, trained on `inventory_data.csv`) is kept for reference: that dataset's usage column behaves like noise, and the model honestly scores R² ≈ -0.01. See [ml/README.md](ml/README.md) for the full story.

## Deployment status

Fully deployed and wired together:

- **Backend**: Supabase project (`umnvrftxfxaunofkwbgh`) with the schema and all 6 edge functions. A scheduled GitHub workflow (`keep-alive.yml`) keeps the free-tier project from pausing.
- **Frontend**: live at [medstockwiseapp.vercel.app](https://medstockwiseapp.vercel.app), pointed at the new backend and verified (routes return 200, bundle contains the new project ref). Vercel's Git integration is connected to this repo's `main` branch for auto-deploy going forward.
- **Prediction API**: live on Render, `/health` and `/predict` verified directly. `PREDICTION_API_URL`/`PREDICTION_API_KEY` set as Supabase secrets, so `run-predictions` now calls the real model rather than its formula fallback.

Full setup, required secrets and the verification checklist are in [docs/deployment.md](docs/deployment.md).

## Future scope

- Data export/reporting (CSV/PDF).
- MFA/WebAuthn for admin accounts.
- A native mobile client (the app is already a installable PWA).
- Feed the accumulating `usage_observations` history back into training, so drift-triggered retrains learn from each hospital's real usage rather than only the public pharmacy dataset.
- Evaluate cross-hospital generalisation on real multi-hospital usage data once it exists.
