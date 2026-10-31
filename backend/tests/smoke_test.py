"""Quick check against the REAL Supabase once the server is running.
Usage (PowerShell):
  $env:TOKEN="<access_token of a resident login>"; python tests/smoke_test.py
Get a token: log in from the app (or Supabase test phone number) and copy session.access_token.
"""
import os
import sys

import httpx

API = os.getenv("API", "http://localhost:8000/api/v1")
TOKEN = os.getenv("TOKEN", "")
c = httpx.Client(base_url=API, timeout=30)


def show(name, r):
    ok = r.status_code < 400
    print(("OK   " if ok else "FAIL ") + f"{name}: {r.status_code} {r.text[:160]}")
    return r


show("health", c.get("/health"))
show("services", c.get("/services?lang=en"))
if not TOKEN:
    sys.exit("Set TOKEN to test the logged-in routes.")
H = {"Authorization": f"Bearer {TOKEN}"}
show("me", c.get("/me", headers=H))
show("return reasons", c.get("/return-reasons", headers=H))
m = show("add member", c.post("/members", headers=H, json={"display_name": "Test Member", "lang": "ta", "pin": "4826"}))
if m.status_code == 201:
    S = {**H, "X-Member-Session": m.json()["member_session"]}
    a = show("create application", c.post("/applications", headers=S, json={"service_id": "name_transfer"}))
    if a.status_code == 201:
        app_id = a.json()["id"]
        show("save answer", c.patch(f"/applications/{app_id}/answers", headers=S,
                                    json={"field": "name", "value": "Lakshmi", "source": "typed"}))
        show("check", c.post(f"/applications/{app_id}/check", headers=S))
        show("delete draft", c.delete(f"/applications/{app_id}", headers=S))
