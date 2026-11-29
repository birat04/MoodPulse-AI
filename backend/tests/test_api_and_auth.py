from app.api.v1.uploads import parse_csv_bytes


def test_csv_parsing_with_mapping_and_dates():
    csv_data = (
        "review,date,brand,source\n"
        "\"Great camera!\",2026-11-01,PixelNova,Twitter\n"
        "\"\",2026-11-02,PixelNova,Twitter\n"
        "\"Terrible battery\",2026-11-03,ApexPhone,Reddit\n"
    ).encode("utf-8")

    rows, skipped = parse_csv_bytes(
        content=csv_data,
        text_column="review",
        date_column="date",
        brand_column="brand",
        source_column="source",
    )
    assert len(rows) == 2
    assert skipped == 1
    assert rows[0]["brand"] == "PixelNova"
    assert rows[0]["published_at"] is not None


def test_auth_and_per_user_data_isolation(client):
    # Register User A
    r1 = client.post(
        "/api/v1/auth/register",
        json={"email": "alice@example.com", "name": "Alice", "password": "password123"},
    )
    assert r1.status_code == 201
    assert client.get("/api/v1/auth/me").json()["email"] == "alice@example.com"

    # Load demo data as Alice
    demo_res = client.post("/api/v1/analyses/demo")
    assert demo_res.status_code == 201
    alice_analysis_id = demo_res.json()["id"]
    assert demo_res.json()["total_posts"] >= 300

    # Export CSV works for Alice
    exp = client.get(f"/api/v1/analyses/{alice_analysis_id}/export")
    assert exp.status_code == 200
    assert "text/csv" in exp.headers["content-type"]

    # Logout Alice and register User B (Bob)
    client.post("/api/v1/auth/logout")
    assert client.get("/api/v1/auth/me").status_code == 401

    r2 = client.post(
        "/api/v1/auth/register",
        json={"email": "bob@example.com", "name": "Bob", "password": "password123"},
    )
    assert r2.status_code == 201

    # Bob cannot see or delete Alice's analysis
    assert client.get("/api/v1/analyses").json()["items"] == []
    assert client.get(f"/api/v1/analyses/{alice_analysis_id}").status_code == 404
    assert client.delete(f"/api/v1/analyses/{alice_analysis_id}").status_code == 404


def test_csv_export_formula_injection_prevention(client):
    client.post(
        "/api/v1/auth/register",
        json={"email": "sec@example.com", "name": "Sec", "password": "password123"},
    )
    csv_bytes = (
        "text,brand\n"
        "\"=CMD('calc')\",EvilBrand\n"
        "\"+1+1\",NormalBrand\n"
    ).encode("utf-8")

    up = client.post(
        "/api/v1/uploads/csv",
        files={"file": ("test.csv", csv_bytes, "text/csv")},
        data={"title": "Injection Test", "text_column": "text", "brand_column": "brand"},
    )
    assert up.status_code == 202
    analysis_id = up.json()["analysis_id"]

    exp = client.get(f"/api/v1/analyses/{analysis_id}/export")
    assert exp.status_code == 200
    body = exp.text
    assert "'=CMD('calc')" in body
    assert "'+1+1" in body
