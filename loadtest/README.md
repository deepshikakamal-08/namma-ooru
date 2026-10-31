# Load test (Locust)

Simulates many concurrent residents hitting **read-only** endpoints:
`/api/v1/health`, `/api/v1/services?lang=ta`, `/api/v1/services/{id}`.
With `LOADTEST_TOKEN` set it also reads `/api/v1/members` and `/api/v1/applications`.

**Never** targets `/voice/*` or document upload/extract (they cost Sarvam credit).
The locustfile refuses to request those paths. The production site is on free plans,
so a watchdog stops the run if more than 20% of requests fail (`LOADTEST_MAX_FAIL`).

## Setup (run from this folder)
```bash
cd loadtest
python -m venv .venv
source .venv/bin/activate          # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
mkdir -p results                   # Windows PowerShell: mkdir results
```

## Run (headless)
Smoke test first, then the two real runs. Only continue if the previous run was clean.
```bash
locust -f locustfile.py --headless -u 10  -r 5  -t 30s --csv results/smoke
locust -f locustfile.py --headless -u 50  -r 10 -t 2m  --csv results/run_50
locust -f locustfile.py --headless -u 100 -r 10 -t 2m  --csv results/run_100
```
Different target: `TARGET=https://example.vercel.app locust ...`
(PowerShell: `$env:TARGET="https://example.vercel.app"`).

Optional authenticated scenario (use a throwaway test account, never commit the token):
```bash
LOADTEST_TOKEN=... locust -f locustfile.py --headless -u 50 -r 10 -t 2m --csv results/run_50_auth
```

## Read the results
Each run writes `results/<name>_stats.csv`. Copy requests/sec, p50, p95, p99 and the
failure % from the `Aggregated` row into `RESULTS.md`. Don't run this right before a demo,
and note that results include your own internet connection's latency.
