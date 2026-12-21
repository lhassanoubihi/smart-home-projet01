"""Contract tests for the standalone Haven house and its Wokwi project."""
import json
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
CATALOG_PATH = ROOT / "haven" / "config" / "catalog.json"
DIAGRAM_PATH = ROOT / "haven" / "wokwi" / "diagram.json"


def catalog():
    return json.loads(CATALOG_PATH.read_text(encoding="utf-8"))


def diagram():
    return json.loads(DIAGRAM_PATH.read_text(encoding="utf-8"))


def test_haven_catalog_has_all_devices_sensors_and_separate_topics():
    data = catalog()
    devices = data["devices"]
    sensors = data["sensors"]
    assert len(devices) == 13
    assert len(sensors) == 8
    assert len({item["id"] for item in devices}) == 13
    assert len({item["actuator"] for item in devices}) == 13
    assert len({item["pin"] for item in devices}) == 13
    assert {item["id"] for item in sensors} == {"dht", "ldr", "pir", "sr04", "mq2", "soil", "pm25", "contact"}
    assert sum(len(item["wires"]) for item in sensors) == 24
    assert data["mqtt"]["baseTopic"] == "haven/haven01"
    assert data["mqtt"]["commands"] == "haven/haven01/commands"
    assert not data["mqtt"]["commands"].startswith("iot/")
    pool = next(item for item in devices if item["id"] == "pool")
    assert pool["actuator"] == "light_pool"
    assert pool["pin"] == "D17"
    assert pool["values"] == ["on", "off"]
    # The legacy diagram and sketch remain separate artifacts; do not require
    # a particular legacy topic implementation in this Haven contract test.
    legacy_diagram = ROOT / "firmware" / "diagram.json"
    assert legacy_diagram.exists()
    assert (ROOT / "firmware" / "sketch.ino").exists()
    assert legacy_diagram.read_text(encoding="utf-8") != DIAGRAM_PATH.read_text(encoding="utf-8")


def test_haven_wokwi_diagram_references_every_catalog_entry():
    data = diagram()
    parts = data["parts"]
    part_ids = [part["id"] for part in parts]
    assert len(part_ids) == len(set(part_ids))
    known = set(part_ids)
    for connection in data["connections"]:
        assert len(connection) == 4
        for endpoint in connection[:2]:
            if endpoint.startswith("$"):
                continue
            part_id, separator, pin = endpoint.partition(":")
            assert separator and pin, endpoint
            assert part_id in known, endpoint
    for sensor in catalog()["sensors"]:
        assert sensor["id"] in known
        assert any(sensor["id"] in endpoint for connection in data["connections"] for endpoint in connection[:2])
    for device in catalog()["devices"]:
        assert any(device["id"] in part_id for part_id in part_ids), device["id"]
        wokwi_pin = device.get("wokwiPin", device["pin"])
        assert any(f"esp:{wokwi_pin}" in connection[:2] for connection in data["connections"]), device["id"]
    # Wokwi's DevKit v1 names GPIO16/17 RX2/TX2, not D16/D17.
    assert ["esp:RX2", "device_garden_resistor:1", "green", []] in data["connections"]
    assert ["esp:TX2", "device_pool_resistor:1", "green", []] in data["connections"]
    assert not any("esp:D16" in endpoint or "esp:D17" in endpoint for connection in data["connections"] for endpoint in connection[:2])
    assert any("pool" in part_id for part_id in part_ids)
    assert ["device_gate_servo:PWM", "esp:D23", "green", []] in data["connections"]
    assert ["device_shades_servo:PWM", "esp:D22", "green", []] in data["connections"]
    assert data["author"] == "Haven smart home"
    for part in parts:
        if part["id"].endswith("_relay"):
            # Wokwi's npn simulation is active-high; Haven uses HIGH=on.
            assert part["attrs"]["transistor"] == "npn", part["id"]


def test_haven_diagram_matches_every_catalog_wire_and_board_pin():
    data = diagram()
    connections = data["connections"]
    actual = {frozenset(connection[:2]) for connection in connections}
    # Pin aliases exposed by wokwi-esp32-devkit-v1. In particular, D16/D17
    # are not valid Wokwi endpoint names on this board: use RX2/TX2 instead.
    board_pins = {
        "3V3", "VIN", "GND.1", "GND.2", "RX0", "TX0", "RX2", "TX2", "VP", "VN",
        "D2", "D4", "D5", "D13", "D14", "D15", "D18", "D19", "D21", "D22",
        "D23", "D25", "D26", "D27", "D32", "D33", "D34", "D35",
    }
    for connection in connections:
        for endpoint in connection[:2]:
            if endpoint.startswith("esp:"):
                assert endpoint.split(":", 1)[1] in board_pins, endpoint

    expected = set()
    for sensor in catalog()["sensors"]:
        sensor_id = sensor["id"]
        if sensor["type"] == "contact":
            expected.add(frozenset((f"{sensor_id}:1", "esp:GND.1")))
            expected.add(frozenset((f"{sensor_id}:2", f"esp:{sensor['signalPin']}")))
            continue
        expected.add(frozenset((f"{sensor_id}:VCC", f"esp:{sensor['supplyPin']}")))
        expected.add(frozenset((f"{sensor_id}:GND", "esp:GND.1")))
        expected.add(frozenset((f"{sensor_id}:{sensor['signalEndpoint']}", f"esp:{sensor['signalPin']}")))
        if sensor.get("signalPin2"):
            expected.add(frozenset((f"{sensor_id}:{sensor['signalEndpoint2']}", f"esp:{sensor['signalPin2']}")))

    for device in catalog()["devices"]:
        device_id = device["id"]
        pin = device.get("wokwiPin", device["pin"])
        if device["output"] == "servo":
            servo = f"device_{device_id}_servo"
            expected.add(frozenset((f"{servo}:PWM", f"esp:{pin}")))
            expected.add(frozenset((f"{servo}:V+", "esp:VIN")))
            expected.add(frozenset((f"{servo}:GND", "esp:GND.2")))
            continue
        resistor = f"device_{device_id}_resistor"
        led = f"device_{device_id}_led"
        if device["output"] == "relay":
            relay = f"device_{device_id}_relay"
            expected.add(frozenset((f"esp:{pin}", f"{relay}:IN")))
            expected.add(frozenset((f"{relay}:VCC", "esp:VIN")))
            expected.add(frozenset((f"{relay}:GND", "esp:GND.1")))
            expected.add(frozenset((f"{relay}:COM", "esp:VIN")))
            expected.add(frozenset((f"{relay}:NO", f"{resistor}:2")))
        else:
            expected.add(frozenset((f"esp:{pin}", f"{resistor}:1")))
        expected.add(frozenset((f"{resistor}:1", f"{led}:A")) if device["output"] == "relay" else frozenset((f"{resistor}:2", f"{led}:A")))
        expected.add(frozenset((f"{led}:C", "esp:GND.2" if device["output"] != "relay" else "esp:GND.1")))

    missing = expected - actual
    assert not missing, sorted(tuple(sorted(pair)) for pair in missing)


def test_haven_firmware_array_and_sensor_pins_match_catalog():
    source = (ROOT / "haven" / "wokwi" / "sketch.ino").read_text(encoding="utf-8")

    def array_body(name):
        pattern = r"\b" + re.escape(name) + r"\s*\[[^\]]+\]\s*=\s*\{(.*?)\}\s*;"
        match = re.search(pattern, source, re.DOTALL)
        assert match, name
        return match.group(1)

    devices = catalog()["devices"]
    assert re.search(r"const int DEVICE_COUNT = 13;", source)
    assert re.findall(r'"([^"]+)"', array_body("DEVICE_IDS")) == [item["id"] for item in devices]
    assert re.findall(r'"([^"]+)"', array_body("ACTUATORS")) == [item["actuator"] for item in devices]
    assert [int(value) for value in re.findall(r"\d+", array_body("DEVICE_PINS"))] == [int(item["pin"][1:]) for item in devices]
    servo_values = re.findall(r"true|false", array_body("DEVICE_SERVOS"))
    assert [value == "true" for value in servo_values] == [item["output"] == "servo" for item in devices]

    pin_numbers = {"VP": 36, "VN": 39}
    for sensor in catalog()["sensors"]:
        sensor_id = sensor["id"].upper()
        if sensor["type"] == "sr04":
            assert f"const int PIN_SR04_TRIG = {sensor['signalPin'][1:]};" in source
            assert f"const int PIN_SR04_ECHO = {sensor['signalPin2'][1:]};" in source
            continue
        number = pin_numbers.get(sensor["signalPin"], int(sensor["signalPin"][1:]) if sensor["signalPin"].startswith("D") else None)
        assert number is not None, sensor["id"]
        assert f"const int PIN_{sensor_id} = {number};" in source, sensor["id"]

    assert 'String("haven/")' in source
    assert 'String("iot/")' not in source
    assert "digitalWrite(DEVICE_PINS[index]" in source
    assert "shadesServo.attach(22);" in source
    assert "gateServo.attach(23);" in source


def test_haven_backend_demo_supports_all_catalog_commands(monkeypatch):
    pytest.importorskip("fastapi")
    pytest.importorskip("httpx")
    monkeypatch.setenv("HAVEN_MQTT_ENABLED", "false")
    monkeypatch.setenv("HAVEN_ADMIN_USERNAME", "admin")
    monkeypatch.setenv("HAVEN_ADMIN_PASSWORD", "haven1234")
    from fastapi.testclient import TestClient
    from haven.backend import app as backend_module

    with TestClient(backend_module.app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json()["devices"] == 13
        assert health.json()["sensors"] == 8
        cors = client.get("/api/health", headers={"Origin": "http://localhost:5173"})
        assert cors.headers["access-control-allow-origin"] == "http://localhost:5173"
        rejected_cors = client.get("/api/health", headers={"Origin": "http://localhost.evil.example"})
        assert "access-control-allow-origin" not in rejected_cors.headers
        assert client.get("/api/haven/devices").status_code == 401
        assert client.get("/api/haven/devices", headers={"Authorization": "Bearer legacy-token"}).status_code == 401
        assert client.post("/api/auth/login", json={"username": "admin", "password": "wrong"}).status_code == 401
        login = client.post("/api/auth/login", json={"username": "admin", "password": "haven1234"})
        assert login.status_code == 200
        assert login.json()["house"] == "haven"
        assert login.json()["role"] == "admin"
        auth = {"Authorization": f"Bearer {login.json()['token']}"}
        assert client.get("/api/auth/me", headers=auth).json()["username"] == "admin"
        assert client.get("/api/haven/devices", headers=auth).json()["count"] == 13
        assert client.get("/api/haven/sensors", headers=auth).json()["count"] == 8

        for device in catalog()["devices"]:
            value = device["values"][0]
            response = client.post(f"/api/haven/devices/{device['id']}/command", json={"value": value}, headers=auth)
            assert response.status_code == 202, device["id"]
            assert response.json()["actuator"] == device["actuator"]
            assert response.json()["transport"] == "local-demo"
            command_id = response.json()["id"]
            assert client.get(f"/api/haven/commands/{command_id}", headers=auth).status_code == 200

        assert client.post("/api/haven/devices/pool/command", json={"value": "invalid"}, headers=auth).status_code == 422
        assert client.post("/api/haven/devices/not-a-device/command", json={"value": "on"}, headers=auth).status_code == 404
        temperature_chat = client.post("/api/haven/assistant/chat", json={"message": "Quelle est la température ?"}, headers=auth)
        assert temperature_chat.status_code == 200
        assert "température" in temperature_chat.json()["message"]
        command_chat = client.post("/api/haven/assistant/chat", json={"message": "Éteins le pool"}, headers=auth)
        assert command_chat.status_code == 200
        assert command_chat.json()["command"]["device_id"] == "pool"
        assert command_chat.json()["command_result"]["value"] == "off"
        telemetry = client.post("/api/haven/telemetry", json={
            "values": {"temperature": 24.2},
            "actuators": {"light_pool": "on"},
        })
        assert telemetry.status_code == 202
        state = client.get("/api/haven/state", headers=auth).json()
        assert state["measurements"]["temperature"]["value"] == 24.2
        assert state["devices"]["pool"]["value"] == "on"
        assert state["controller"]["group"] == "haven01"
        assert backend_module.COMMANDS_TOPIC == "haven/haven01/commands"
        assert client.post("/api/auth/logout", headers=auth).status_code == 200
        assert client.get("/api/haven/state", headers=auth).status_code == 401
