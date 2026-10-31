"""Namma Ooru load test (Locust).

SAFE BY DESIGN
  * Only cheap, read-only endpoints are called.
  * Anything that can cost money (voice, document upload/extract) is blocked by
    _check_path(): the test crashes immediately instead of sending the request.
  * A watchdog stops the run early if the error rate gets too high, which also
    protects the free Vercel/Supabase plans if they start throttling (HTTP 429/5xx).

Env vars
  TARGET             base URL (default: https://namma-ooru-six.vercel.app)
  LOADTEST_TOKEN     optional; enables the authenticated scenario. Never commit it.
  LOADTEST_MAX_FAIL  abort threshold as a fraction (default 0.2 = 20%)
"""
import os
import random

import gevent
from locust import HttpUser, between, events, task

TARGET = os.getenv("TARGET", "https://namma-ooru-six.vercel.app")
TOKEN = os.getenv("LOADTEST_TOKEN")
MAX_FAIL_RATIO = float(os.getenv("LOADTEST_MAX_FAIL", "0.2"))
MIN_REQUESTS_BEFORE_ABORT = 50

# Any path containing one of these words is never requested.
BLOCKED_WORDS = ("voice", "upload", "extract", "document")


def _check_path(path: str) -> None:
    low = path.lower()
    for word in BLOCKED_WORDS:
        if word in low:
            raise AssertionError(f"Refusing to load-test paid/unsafe endpoint: {path}")


def _extract_ids(payload):
    """Pull service ids out of the /services response (list, or dict wrapping a list)."""
    items = payload
    if isinstance(payload, dict):
        items = payload.get("items") or payload.get("services") or payload.get("data") or []
    return [it["id"] for it in items if isinstance(it, dict) and "id" in it]


class _Base(HttpUser):
    abstract = True
    host = TARGET
    wait_time = between(1, 3)
    auth_headers = {}

    def get(self, path, name=None):
        _check_path(path)
        with self.client.get(
            path, name=name or path, headers=self.auth_headers, catch_response=True
        ) as resp:
            if resp.status_code >= 400:
                resp.failure(f"HTTP {resp.status_code}")
            else:
                resp.success()
            return resp


class Resident(_Base):
    """Anonymous visitor browsing the service catalogue."""

    weight = 5

    def on_start(self):
        self.service_ids = []
        resp = self.get("/api/v1/services?lang=ta", name="/api/v1/services?lang=ta")
        try:
            self.service_ids = _extract_ids(resp.json())
        except ValueError:
            pass

    @task(2)
    def health(self):
        self.get("/api/v1/health")

    @task(5)
    def services_list(self):
        self.get("/api/v1/services?lang=ta", name="/api/v1/services?lang=ta")

    @task(3)
    def service_detail(self):
        if not self.service_ids:
            return self.services_list()
        sid = random.choice(self.service_ids)
        self.get(f"/api/v1/services/{sid}", name="/api/v1/services/{id}")


if TOKEN:

    class AuthedResident(_Base):
        """Logged-in user reading their own data. Only defined when LOADTEST_TOKEN is set."""

        weight = 1
        auth_headers = {"Authorization": f"Bearer {TOKEN}"}

        @task(1)
        def members(self):
            self.get("/api/v1/members")

        @task(1)
        def applications(self):
            self.get("/api/v1/applications")


def _watchdog(environment):
    while True:
        gevent.sleep(5)
        total = environment.stats.total
        if total.num_requests >= MIN_REQUESTS_BEFORE_ABORT and total.fail_ratio > MAX_FAIL_RATIO:
            print(
                f"\n[watchdog] failure rate {total.fail_ratio:.0%} > {MAX_FAIL_RATIO:.0%}. "
                "Stopping the test to protect the free plan."
            )
            environment.process_exit_code = 1
            environment.runner.quit()
            return


@events.test_start.add_listener
def _start_watchdog(environment, **_kwargs):
    gevent.spawn(_watchdog, environment)
