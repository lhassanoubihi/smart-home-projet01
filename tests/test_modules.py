"""Contrats des modules optionnels et de l'administration des comptes."""
import time

from simulator.device_sim import Device


def make_device():
    device = Device()
    device.published = []
    device.publish = lambda leaf, payload, retain=False: device.published.append((leaf, payload))
    return device


def test_garden_hysteresis_and_remote_pump():
    device = make_device()
    device.values["soil_moisture"] = 30
    device.rules()
    assert device.pump is True
    device.values["soil_moisture"] = 50
    device.rules()
    assert device.pump is True       # pas de bascule entre 35 et 60
    device.values["soil_moisture"] = 65
    device.rules()
    assert device.pump is False

    device.manual = False
    device.command({"id": "pump-test", "actuator": "pump", "value": "on", "ts": int(time.time())})
    assert device.pump is True
    assert device.manual is True


def test_pm25_alert_and_clear():
    device = make_device()
    device.values["pm25"] = 42
    device.rules()
    assert device.air_alarm is True
    assert any(leaf == "alerts" and payload.get("type") == "air_quality" for leaf, payload in device.published)
    device.values["pm25"] = 20
    device.rules()
    assert device.air_alarm is False


def test_admin_user_permissions_and_revocation(stack, auth):
    with stack.http() as c:
        admin = auth["admin"]
        assert c.get("/api/users", headers=auth["resident"]).status_code == 403
        created = c.post("/api/users", headers=admin, json={
            "username": "module-test", "password": "motdepasse-test",
            "role": "resident",
            "features": {"garden": False, "air_quality": False, "voice_assistant": False},
        })
        assert created.status_code == 201, created.text
        user_id = created.json()["id"]
        login = c.post("/api/auth/login", json={"username": "module-test", "password": "motdepasse-test"})
        assert login.status_code == 200, login.text
        user = {"Authorization": "Bearer " + login.json()["token"]}
        assert c.get("/api/auth/me", headers=user).json()["features"]["garden"] is False
        assert c.post("/api/commands", headers=user, json={"actuator": "pump", "value": "on"}).status_code == 403

        import psycopg
        with psycopg.connect(stack.dburl) as db:
            for sensor, value, unit in (("soil_moisture", 42, "%"), ("pm25", 8, "µg/m³")):
                db.execute(
                    "INSERT INTO measurements(device_id,sensor,value,unit,\"timestamp\",msg_id) "
                    "VALUES('esp32-groupe01',%s,%s,%s,now(),%s) ON CONFLICT DO NOTHING",
                    (sensor, value, unit, f"module-permission-{sensor}"),
                )
        assert "soil_moisture" in c.get("/api/measurements/latest", headers=admin).json()["measurements"]
        assert "soil_moisture" not in c.get("/api/measurements/latest", headers=user).json()["measurements"]
        assert "pm25" not in c.get("/api/measurements/latest", headers=user).json()["measurements"]

        updated = c.patch(f"/api/users/{user_id}", headers=admin, json={
            "features": {"garden": True, "air_quality": True, "voice_assistant": True},
        })
        assert updated.status_code == 200, updated.text
        assert c.get("/api/auth/me", headers=user).json()["features"]["garden"] is True
        assert "soil_moisture" in c.get("/api/measurements/latest", headers=user).json()["measurements"]
        assert "pm25" in c.get("/api/measurements/latest", headers=user).json()["measurements"]
        assert c.post("/api/commands", headers=user, json={"actuator": "pump", "value": "on"}).status_code == 202

        # Un administrateur ne peut pas se retirer lui-même du dernier rôle admin.
        admin_id = next(item["id"] for item in c.get("/api/users", headers=admin).json() if item["username"] == "admin")
        assert c.patch(f"/api/users/{admin_id}", headers=admin, json={"active": False}).status_code == 400

        assert c.patch(f"/api/users/{user_id}", headers=admin, json={"active": False}).status_code == 200
        assert c.get("/api/auth/me", headers=user).status_code == 401
        assert c.post("/api/auth/login", json={"username": "module-test", "password": "motdepasse-test"}).status_code == 401
