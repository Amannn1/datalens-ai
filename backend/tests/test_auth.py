# Integration test covering registration, login, and current-user lookup.

def test_register_login_and_me(client):
    registered = client.post(
        "/api/v1/auth/register",
        json={"email": "test@example.com", "password": "password123", "display_name": "Test User"},
    )
    assert registered.status_code == 201

    logged_in = client.post(
        "/api/v1/auth/login",
        json={"email": "test@example.com", "password": "password123"},
    )
    assert logged_in.status_code == 200
    token = logged_in.json()["access_token"]

    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "test@example.com"
    assert me.json()["is_guest"] is False


def test_guest_session_home_metadata_and_upgrade_keeps_datasets(client):
    home_anon = client.get("/api/v1/workspace/home")
    assert home_anon.status_code == 200
    assert home_anon.json()["sample_available"] is True
    assert len(home_anon.json()["modules"]) == 5

    guest = client.post("/api/v1/auth/guest")
    assert guest.status_code == 201
    guest_headers = {"Authorization": f"Bearer {guest.json()['access_token']}"}

    me = client.get("/api/v1/auth/me", headers=guest_headers)
    assert me.status_code == 200
    assert me.json()["is_guest"] is True

    sample = client.post("/api/v1/datasets/sample", headers=guest_headers)
    assert sample.status_code == 201
    dataset_id = sample.json()["id"]

    upgraded = client.post(
        "/api/v1/auth/upgrade-guest",
        headers=guest_headers,
        json={"email": "saved_user@example.com", "password": "strongpass123", "display_name": "Saved User"},
    )
    assert upgraded.status_code == 200
    assert upgraded.json()["email"] == "saved_user@example.com"
    assert upgraded.json()["is_guest"] is False

    # Dataset uploaded as guest stays owned after account upgrade
    ds_check = client.get(f"/api/v1/datasets/{dataset_id}", headers=guest_headers)
    assert ds_check.status_code == 200
    assert ds_check.json()["name"] == "sales.csv"
