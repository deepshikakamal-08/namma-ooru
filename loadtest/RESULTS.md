# Load test results

Target: https://namma-ooru-six.vercel.app
Date: ____
Run from: ____ (machine / network)
Scenarios: health, services list, service detail (anonymous only / + authenticated: yes/no)
Not tested on purpose: voice and document upload/extract (they cost money).

| Users | Duration | Requests/sec | p50 (ms) | p95 (ms) | p99 (ms) | Error % |
|------:|---------:|-------------:|---------:|---------:|---------:|--------:|
| 10 (smoke) | 30 s | ____ | ____ | ____ | ____ | ____ |
| 50    | 2 min | ____ | ____ | ____ | ____ | ____ |
| 100   | 2 min | ____ | ____ | ____ | ____ | ____ |

Watchdog triggered? ____ (if yes: at how many users, and which status codes)

## What this means
_Fill in after running, using only the numbers above._
- Did latency stay flat from 50 to 100 users, or grow sharply?
- Any 429/5xx errors? That shows where the free plans start throttling.
- Which endpoint was slowest (see the per-endpoint rows in the CSV)?
- Conclusion: how many simultaneous users the app handled comfortably, with the caveat
  that this tests read-only endpoints only, not voice or uploads.
