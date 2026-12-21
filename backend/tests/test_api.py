"""End-to-end API tests against the seeded demo market."""

from datetime import date, datetime, timedelta

import pytest

from tests.conftest import login


def _future(days: int = 3, hour: int = 11) -> str:
    return (datetime.now() + timedelta(days=days)).replace(hour=hour, minute=0, second=0, microsecond=0).isoformat()


def _new_rental(client, headers, **overrides) -> dict:
    body = {
        "kind": "apartment",
        "listing": "rent",
        "district": "khalda",
        "price": 650,
        "area_sqm": 140,
        "bedrooms": 3,
        "bathrooms": 2,
        "floor": 2,
        "year_built": 2019,
        "parking": 1,
        "amenities": ["elevator", "balcony"],
    }
    body.update(overrides)
    r = client.post("/api/manage/properties", headers=headers, json=body)
    assert r.status_code == 201, r.text
    return r.json()


# ── Auth & access ───────────────────────────────────────────────────────


def test_health_and_openapi(client):
    assert client.get("/api/health").json()["status"] == "ok"
    paths = client.get("/openapi.json").json()["paths"]
    assert "/api/ai/valuate" in paths and "/api/leases/{lease_id}" in paths


def test_login_rejects_wrong_password_and_throttles(client):
    for _ in range(8):
        assert client.post("/api/auth/login", json={"email": "rana@manzil.dev", "password": "nope"}).status_code == 401
    r = client.post("/api/auth/login", json={"email": "rana@manzil.dev", "password": "manzil12345"})
    assert r.status_code == 429
    assert int(r.headers["retry-after"]) > 0


def test_register_creates_a_tenant_account(client):
    r = client.post(
        "/api/auth/register", json={"name": "New Renter", "email": "new.renter@example.com", "password": "s3cure-pass"}
    )
    assert r.status_code == 201
    assert r.json()["user"]["role"] == "tenant"
    dup = client.post(
        "/api/auth/register", json={"name": "Again", "email": "NEW.renter@example.com", "password": "s3cure-pass"}
    )
    assert dup.status_code == 409


def test_role_guards(client, tenant, owner):
    assert client.get("/api/leads", headers=tenant).status_code == 403
    assert client.get("/api/admin/users", headers=owner).status_code == 403
    assert client.get("/api/dashboard").status_code == 401


# ── Search & listings ───────────────────────────────────────────────────


def test_structured_search_filters_and_paginates(client):
    r = client.get("/api/properties", params={"listing": "sale", "kind": "villa", "min_bedrooms": 5, "size": 5})
    data = r.json()
    assert r.status_code == 200 and data["total"] > 0
    assert len(data["items"]) <= 5
    for item in data["items"]:
        assert item["listing"] == "sale" and item["kind"] == "villa" and item["bedrooms"] >= 5
        assert item["status"] in ("active", "under_offer")
        assert item["price_signal"] in ("below", "fair", "above")


def test_natural_language_search_in_arabic(client):
    data = client.get("/api/properties", params={"q": "شقة للبيع في خلدا تحت 200 ألف"}).json()
    assert data["filters"] == {"listing": "sale", "kind": "apartment", "district": "khalda", "max_price": 200000.0}
    assert {c["key"] for c in data["understood"]} == {"listing", "kind", "district", "max_price"}
    assert all(i["district"] == "khalda" and i["price"] <= 200_000 for i in data["items"])


def test_explicit_filters_override_the_text(client):
    data = client.get("/api/properties", params={"q": "villa in abdoun", "district": "dabouq"}).json()
    assert data["filters"]["district"] == "dabouq"


def test_sorting_and_bbox(client):
    items = client.get("/api/properties", params={"listing": "rent", "sort": "price_asc", "size": 20}).json()["items"]
    prices = [i["price"] for i in items]
    assert prices == sorted(prices)
    box = client.get("/api/properties", params={"bbox": "31.94,35.87,31.96,35.90", "size": 60}).json()["items"]
    assert all(31.94 <= i["lat"] <= 31.96 and 35.87 <= i["lng"] <= 35.90 for i in box)


def test_amenity_filter(client):
    items = client.get("/api/properties", params={"amenities": ["pool", "garden"], "size": 60}).json()["items"]
    assert items
    assert all(i["kind"] in ("villa", "townhouse", "apartment") for i in items)


def test_property_detail_hides_owner_contact_from_the_public(client, owner):
    pid = client.get("/api/properties", params={"size": 1}).json()["items"][0]["id"]
    public = client.get(f"/api/properties/{pid}").json()
    assert public["owner"]["email"] == "" and public["can_manage"] is False
    views = public["views"]
    assert client.get(f"/api/properties/{pid}").json()["views"] == views + 1


def test_listing_valuation_and_similar(client):
    pid = client.get("/api/properties", params={"listing": "sale", "kind": "apartment", "size": 1}).json()["items"][0][
        "id"
    ]
    v = client.get(f"/api/properties/{pid}/valuation").json()
    assert v["low"] < v["value"] < v["high"]
    assert v["verdict"] in ("below", "fair", "above") and v["gross_yield_pct"] > 2
    assert pid not in [c["id"] for c in v["comparables"]]
    assert v["model"]["mape"] < 15
    similar = client.get(f"/api/properties/{pid}/similar").json()
    assert 0 < len(similar) <= 4 and pid not in [s["id"] for s in similar]


def test_ai_valuate_and_model_card(client):
    r = client.post(
        "/api/ai/valuate",
        json={
            "kind": "apartment",
            "listing": "sale",
            "district": "abdoun",
            "area_sqm": 180,
            "bedrooms": 3,
            "bathrooms": 3,
            "floor": 4,
            "year_built": 2020,
            "parking": 2,
            "amenities": ["view"],
            "asking_price": 400_000,
        },
    )
    v = r.json()
    assert r.status_code == 200
    assert 120_000 < v["value"] < 320_000  # Abdoun ≈ 1,100 JOD/m²
    assert v["drivers"][0]["label_ar"]
    cheap = client.post(
        "/api/ai/valuate",
        json={
            "kind": "apartment",
            "listing": "sale",
            "district": "jubeiha",
            "area_sqm": 180,
            "bedrooms": 3,
            "bathrooms": 3,
            "floor": 4,
            "year_built": 2020,
            "parking": 2,
            "amenities": ["view"],
        },
    ).json()
    assert cheap["value"] < v["value"] * 0.7
    card = client.get("/api/ai/model").json()
    assert card["sale"]["n"] > 200 and card["sale"]["r2"] > 0.9
    assert (
        client.post(
            "/api/ai/valuate", json={"kind": "apartment", "listing": "sale", "district": "atlantis", "area_sqm": 100}
        ).status_code
        == 422
    )


def test_favorites(client, tenant):
    pid = client.get("/api/properties", params={"size": 1, "sort": "popular"}).json()["items"][0]["id"]
    assert client.post(f"/api/properties/{pid}/favorite", headers=tenant).status_code == 204
    assert pid in [p["id"] for p in client.get("/api/me/favorites", headers=tenant).json()]
    assert client.get(f"/api/properties/{pid}", headers=tenant).json()["favorite"] is True
    assert client.delete(f"/api/properties/{pid}/favorite", headers=tenant).status_code == 204


# ── Listing management ──────────────────────────────────────────────────


def test_owner_creates_listing_with_ai_copy(client, owner):
    p = _new_rental(client, owner, furnished=True)
    assert p["ref"].startswith("MZ-")
    assert "Khalda" in p["title_en"] and "خلدا" in p["title_ar"]
    assert "140" in p["description_ar"]
    assert p["can_manage"] is True and p["price_signal"] in ("below", "fair", "above")
    bad = client.post(
        "/api/manage/properties",
        headers=owner,
        json={
            "kind": "apartment",
            "listing": "rent",
            "district": "khalda",
            "price": 500,
            "area_sqm": 100,
            "amenities": ["helipad"],
        },
    )
    assert bad.status_code == 422


def test_owners_cannot_touch_each_others_listings(client, owner, other_owner):
    p = _new_rental(client, owner)
    r = client.patch(f"/api/manage/properties/{p['id']}", headers=other_owner, json={"price": 1})
    assert r.status_code == 403
    mine = client.get("/api/manage/properties", headers=other_owner, params={"size": 100}).json()["items"]
    assert p["id"] not in [x["id"] for x in mine]


def test_price_drop_notifies_people_who_saved_the_listing(client, owner, tenant):
    p = _new_rental(client, owner, price=900)
    client.post(f"/api/properties/{p['id']}/favorite", headers=tenant)
    r = client.patch(f"/api/manage/properties/{p['id']}", headers=owner, json={"price": 810})
    assert r.status_code == 200
    titles = [n["title"] for n in client.get("/api/notifications", headers=tenant).json()["items"]]
    assert any("Price drop −10%" in t for t in titles)


def test_only_admin_can_feature(client, owner, admin):
    p = _new_rental(client, owner)
    assert client.patch(f"/api/manage/properties/{p['id']}", headers=owner, json={"featured": True}).status_code == 403
    assert client.patch(f"/api/manage/properties/{p['id']}", headers=admin, json={"featured": True}).json()["featured"]


def test_archived_listings_leave_public_search(client, owner):
    p = _new_rental(client, owner)
    assert client.delete(f"/api/manage/properties/{p['id']}", headers=owner).status_code == 204
    assert client.get(f"/api/properties/{p['id']}").status_code == 404
    assert client.get(f"/api/properties/{p['id']}", headers=owner).status_code == 200


# ── Sales pipeline ──────────────────────────────────────────────────────


def _active_agent_listing(client, agent) -> dict:
    items = client.get("/api/manage/properties", headers=agent, params={"status": "active", "listing": "sale"}).json()
    return items["items"][0]


def test_inquiry_creates_scored_lead_and_notifies_agent(client, agent):
    p = _active_agent_listing(client, agent)
    r = client.post(
        f"/api/properties/{p['id']}/inquiries",
        json={
            "name": "Rami Test",
            "email": "rami@example.com",
            "phone": "+962790000000",
            "budget": p["price"],
            "message": "Cash buyer, ready to move. Can I visit this week?",
            "viewing_at": _future(2),
        },
    )
    lead = r.json()
    assert r.status_code == 201
    assert lead["band"] == "hot" and lead["stage"] == "new"
    assert len(lead["viewings"]) == 1
    notes = client.get("/api/notifications", headers=agent).json()
    assert any("Rami Test" in n["title"] for n in notes["items"]) and notes["unread"] > 0
    assert client.post(f"/api/properties/{p['id']}/inquiries", json={"name": "No Contact"}).status_code == 422


def test_pipeline_rules_and_closing_a_deal(client, agent, owner):
    p = _active_agent_listing(client, agent)
    lead = client.post(
        f"/api/properties/{p['id']}/inquiries", json={"name": "Dana Flow", "phone": "+962", "budget": p["price"]}
    ).json()
    lid = lead["id"]
    assert client.patch(f"/api/leads/{lid}", headers=agent, json={"stage": "won"}).status_code == 409
    assert client.patch(f"/api/leads/{lid}", headers=agent, json={"stage": "lost"}).status_code == 422
    v = client.post(f"/api/leads/{lid}/viewings", headers=agent, json={"starts_at": _future(4, 9)})
    assert v.status_code == 201
    assert client.get(f"/api/leads/{lid}", headers=agent).json()["stage"] == "viewing"
    client.patch(f"/api/viewings/{v.json()['id']}", headers=agent, json={"status": "done", "feedback": "Liked it"})
    assert client.patch(f"/api/leads/{lid}", headers=agent, json={"stage": "offer"}).status_code == 200
    assert client.get(f"/api/properties/{p['id']}", headers=agent).json()["status"] == "under_offer"
    won = client.patch(f"/api/leads/{lid}", headers=agent, json={"stage": "won"}).json()
    assert won["stage"] == "won" and "attended_viewing" in won["score_reasons"]
    assert client.get(f"/api/properties/{p['id']}", headers=agent).json()["status"] == "sold"


def test_viewing_clash_is_rejected(client, agent):
    p = _active_agent_listing(client, agent)
    a = client.post(f"/api/properties/{p['id']}/inquiries", json={"name": "Clash One", "phone": "1"}).json()
    b = client.post(f"/api/properties/{p['id']}/inquiries", json={"name": "Clash Two", "phone": "2"}).json()
    when = _future(9, 14)
    assert client.post(f"/api/leads/{a['id']}/viewings", headers=agent, json={"starts_at": when}).status_code == 201
    assert client.post(f"/api/leads/{b['id']}/viewings", headers=agent, json={"starts_at": when}).status_code == 409


def test_agents_only_see_their_leads(client, agent):
    mine = client.get("/api/leads", headers=agent).json()
    me = client.get("/api/auth/me", headers=agent).json()
    assert mine and all(lead["agent_id"] == me["id"] for lead in mine)


# ── Leases & rent collection ────────────────────────────────────────────


@pytest.fixture()
def fresh_lease(client, owner):
    p = _new_rental(client, owner, price=700)
    start = date.today().replace(day=1) - timedelta(days=62)
    r = client.post(
        "/api/leases",
        headers=owner,
        json={
            "property_id": p["id"],
            "tenant_name": "Lease Tester",
            "tenant_email": f"lease{p['id']}@example.com",
            "start_date": start.replace(day=1).isoformat(),
            "months": 12,
            "deposit": 700,
            "payment_day": 1,
        },
    )
    assert r.status_code == 201, r.text
    return p, r.json()


def test_lease_builds_schedule_and_charges_late_fees(client, fresh_lease):
    _, lease = fresh_lease
    assert len(lease["installments"]) == 12
    assert lease["monthly_rent"] == 700
    overdue = [i for i in lease["installments"] if i["state"] == "overdue"]
    assert len(overdue) >= 2
    assert all(i["late_fee"] == 35 for i in overdue)  # 5% once past the 5-day grace period
    assert lease["arrears"] == pytest.approx(sum(i["amount"] + i["late_fee"] for i in overdue))
    assert lease["risk"]["band"] in ("medium", "high")


def test_overlapping_lease_is_rejected(client, owner, fresh_lease):
    p, lease = fresh_lease
    r = client.post(
        "/api/leases",
        headers=owner,
        json={
            "property_id": p["id"],
            "tenant_name": "Someone Else",
            "tenant_email": "else@example.com",
            "start_date": date.today().isoformat(),
        },
    )
    assert r.status_code == 409


def test_payments_partial_full_and_overpay(client, owner, fresh_lease):
    _, lease = fresh_lease
    inst = next(i for i in lease["installments"] if i["state"] == "overdue")
    due = inst["amount"] + inst["late_fee"]
    r = client.post(f"/api/installments/{inst['id']}/pay", headers=owner, json={"amount": 300, "method": "cash"})
    assert r.status_code == 200
    assert (
        client.post(
            f"/api/installments/{inst['id']}/pay", headers=owner, json={"amount": due, "method": "cash"}
        ).status_code
        == 422
    )
    done = client.post(
        f"/api/installments/{inst['id']}/pay", headers=owner, json={"amount": due - 300, "method": "transfer"}
    ).json()
    paid = next(i for i in done["installments"] if i["id"] == inst["id"])
    assert paid["state"] == "paid"
    assert (
        client.post(
            f"/api/installments/{inst['id']}/pay", headers=owner, json={"amount": 1, "method": "cash"}
        ).status_code
        == 409
    )


def test_tenant_sees_and_pays_own_lease_online(client, tenant):
    leases = client.get("/api/leases", headers=tenant).json()
    assert len(leases) >= 1
    lease = client.get(f"/api/leases/{leases[0]['id']}", headers=tenant).json()
    upcoming = next(i for i in lease["installments"] if i["state"] in ("due", "upcoming"))
    assert (
        client.post(
            f"/api/installments/{upcoming['id']}/pay", headers=tenant, json={"amount": 10, "method": "cash"}
        ).status_code
        == 422
    )
    r = client.post(f"/api/installments/{upcoming['id']}/pay", headers=tenant, json={"amount": 10, "method": "cliq"})
    assert r.status_code == 200


def test_tenant_cannot_read_other_leases(client, tenant, owner):
    mine = {x["id"] for x in client.get("/api/leases", headers=tenant).json()}
    others = [x for x in client.get("/api/leases", headers=owner).json() if x["id"] not in mine]
    assert client.get(f"/api/leases/{others[0]['id']}", headers=tenant).status_code == 404


def test_terminate_lease_frees_the_listing(client, owner, fresh_lease):
    p, lease = fresh_lease
    r = client.post(f"/api/leases/{lease['id']}/terminate", headers=owner).json()
    assert r["status"] == "terminated"
    assert all(i["due_date"] <= date.today().isoformat() or i["paid_amount"] > 0 for i in r["installments"])
    assert client.get(f"/api/properties/{p['id']}").json()["status"] == "active"


def test_rent_roll_csv(client, owner):
    r = client.get("/api/leases/rent-roll.csv", headers=owner)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    lines = r.text.strip().splitlines()
    assert lines[0].startswith("lease,property,district,tenant") and len(lines) > 5


# ── Maintenance ─────────────────────────────────────────────────────────


def test_tenant_reports_issue_and_ai_triages_it(client, tenant, owner):
    lease = client.get("/api/leases", headers=tenant).json()[0]
    r = client.post(
        "/api/maintenance",
        headers=tenant,
        json={
            "property_id": lease["property_id"],
            "title": "تسريب مياه من ماسورة المطبخ",
            "description": "الماء على الأرض",
        },
    )
    m = r.json()
    assert r.status_code == 201
    assert m["category"] == "plumbing" and m["priority"] == "high"
    assert m["triage"]["vendor"] and m["overdue"] is False
    assert any("Maintenance" in n["title"] for n in client.get("/api/notifications", headers=owner).json()["items"])
    other = client.get("/api/properties", params={"size": 1, "listing": "sale"}).json()["items"][0]
    denied = client.post("/api/maintenance", headers=tenant, json={"property_id": other["id"], "title": "Broken door"})
    assert denied.status_code == 403


def test_maintenance_workflow(client, owner):
    p = _new_rental(client, owner)
    m = client.post(
        "/api/maintenance",
        headers=owner,
        json={"property_id": p["id"], "title": "Heating boiler broken", "description": "No heating in the whole flat"},
    ).json()
    assert (m["category"], m["priority"], m["status"]) == ("hvac", "high", "open")
    assert client.patch(f"/api/maintenance/{m['id']}", headers=owner, json={"status": "assigned"}).json()["vendor"]
    done = client.patch(f"/api/maintenance/{m['id']}", headers=owner, json={"status": "resolved", "cost": 85}).json()
    assert done["status"] == "resolved" and done["resolved_at"] and done["cost"] == 85
    r = client.patch(f"/api/maintenance/{m['id']}", headers=owner, json={"status": "in_progress"})
    assert r.status_code == 409


def test_urgent_maintenance_escalates_to_admins(client, owner, admin):
    p = _new_rental(client, owner)
    before = client.get("/api/notifications", headers=admin).json()["unread"]
    m = client.post(
        "/api/maintenance",
        headers=owner,
        json={
            "property_id": p["id"],
            "title": "Gas smell in the kitchen",
            "description": "Strong gas smell near the stove",
        },
    ).json()
    assert m["priority"] == "urgent" and m["triage"]["safety"] is True
    inbox = client.get("/api/notifications", headers=admin).json()
    assert inbox["unread"] == before + 1 and inbox["items"][0]["title"].startswith("URGENT")


# ── Analytics, admin, realtime ──────────────────────────────────────────


def test_manager_dashboard(client, owner):
    d = client.get("/api/dashboard", headers=owner).json()
    k = d["kpis"]
    assert k["listings"] > 0 and k["rent_roll"] > 0 and 0 <= k["occupancy"] <= 100
    assert len(d["collections"]) == 12
    assert {f["stage"] for f in d["funnel"]} == {"new", "contacted", "viewing", "offer", "won", "lost"}
    assert any(i["kind"] == "pricing" for i in d["insights"])
    assert set(d["aging"]) == {"0_30", "31_60", "61_90", "90_plus"}


def test_tenant_dashboard(client, tenant):
    d = client.get("/api/dashboard", headers=tenant).json()
    assert d["role"] == "tenant" and d["leases"] and d["upcoming"]


def test_public_market_report(client):
    m = client.get("/api/market").json()
    assert len(m["districts"]) == 14
    abdoun = next(d for d in m["districts"] if d["district"] == "abdoun")
    jubeiha = next(d for d in m["districts"] if d["district"] == "jubeiha")
    assert abdoun["sale_ppsqm"] > jubeiha["sale_ppsqm"]
    assert 3 < abdoun["gross_yield"] < 10
    assert len(m["index"]) == 12


def test_admin_users_and_audit(client, admin):
    r = client.post(
        "/api/admin/users",
        headers=admin,
        json={"name": "New Agent", "email": "new.agent@manzil.dev", "password": "agent-pass-1", "role": "agent"},
    )
    assert r.status_code == 201
    uid = r.json()["id"]
    assert client.patch(f"/api/admin/users/{uid}", headers=admin, json={"active": False}).json()["active"] is False
    assert (
        client.post("/api/auth/login", json={"email": "new.agent@manzil.dev", "password": "agent-pass-1"}).status_code
        == 403
    )
    me = client.get("/api/auth/me", headers=admin).json()
    assert client.patch(f"/api/admin/users/{me['id']}", headers=admin, json={"active": False}).status_code == 409
    log = client.get("/api/admin/audit", headers=admin).json()
    assert log and {"user_name", "action", "entity"} <= set(log[0])


def test_live_notifications_over_websocket(client, agent):
    token = agent["Authorization"].split()[1]
    p = _active_agent_listing(client, agent)
    with client.websocket_connect(f"/api/ws?token={token}") as ws:
        assert ws.receive_json()["type"] == "hello"
        ws.send_text("ping")
        assert ws.receive_json()["type"] == "pong"
        client.post(f"/api/properties/{p['id']}/inquiries", json={"name": "Live Lead", "phone": "+962"})
        event = ws.receive_json()
        assert event["type"] == "notification" and "Live Lead" in event["notification"]["title"]


def test_websocket_rejects_bad_token(client):
    from starlette.websockets import WebSocketDisconnect

    with pytest.raises(WebSocketDisconnect), client.websocket_connect("/api/ws?token=bad") as ws:
        ws.receive_json()


def test_notifications_mark_read(client, agent):
    client.post("/api/notifications/read", headers=agent)
    assert client.get("/api/notifications", headers=agent).json()["unread"] == 0


def test_disabled_session_is_refused(client, admin):
    client.post(
        "/api/admin/users",
        headers=admin,
        json={"name": "Temp Owner", "email": "temp.owner@manzil.dev", "password": "owner-pass-1", "role": "owner"},
    )
    headers = login_raw(client, "temp.owner@manzil.dev", "owner-pass-1")
    uid = client.get("/api/auth/me", headers=headers).json()["id"]
    client.patch(f"/api/admin/users/{uid}", headers=admin, json={"active": False})
    assert client.get("/api/dashboard", headers=headers).status_code == 401


def login_raw(client, email, password):
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_seeded_accounts_work(client):
    for email in ("admin@manzil.dev", "agent@manzil.dev", "owner@manzil.dev", "tenant@manzil.dev"):
        assert login(client, email)
