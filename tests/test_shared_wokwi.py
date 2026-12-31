"""Static contracts for the single-ESP32 Haven + legacy Wokwi project.

These tests validate source files only. Arduino compilation and a real Wokwi
simulation still require the tools and credentials on the developer machine.
"""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT / "shared-wokwi"
CATALOG = json.loads((ROOT / "haven/config/catalog.json").read_text(encoding="utf-8"))


def load_generator():
    spec = importlib.util.spec_from_file_location(
        "shared_wokwi_generate_diagram", PROJECT / "generate_diagram.py"
    )
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


def diagram():
    return json.loads((PROJECT / "diagram.json").read_text(encoding="utf-8"))


def firmware():
    return (PROJECT / "sketch.ino").read_text(encoding="utf-8")


def wire(data, first, second):
    return any(frozenset(connection[:2]) == frozenset((first, second))
               for connection in data["connections"])


def other_endpoint(data, endpoint):
    matches = [connection[1 - index]
               for connection in data["connections"]
               for index in (0, 1)
               if connection[index] == endpoint]
    assert len(matches) == 1, (endpoint, matches)
    return matches[0]


def address(data, part_id):
    result = 0x20
    for bit, pin in enumerate(("A0", "A1", "A2")):
        power = other_endpoint(data, f"{part_id}:{pin}")
        assert power in {"esp:3V3", "esp:GND.1", "esp:GND.2"}
        if power == "esp:3V3":
            result |= 1 << bit
    return result


def test_generated_diagram_is_reproducible_and_has_one_esp32():
    data = diagram()
    assert data == load_generator().build_diagram()
    part_ids = [part["id"] for part in data["parts"]]
    assert len(part_ids) == len(set(part_ids))
    assert sum(part["type"] == "wokwi-esp32-devkit-v1" for part in data["parts"]) == 1
    assert "chip-mcp23017" not in data["dependencies"]
    expander_types = {
        part["id"]: part["type"]
        for part in data["parts"]
        if part["id"].endswith("_expander")
    }
    assert expander_types == {
        "room_relay_expander": "chip-room-mcp23017",
        "haven_relay_expander": "chip-haven-mcp23017",
        "command_input_expander": "chip-command-mcp23017",
    }
    known = set(part_ids)
    for connection in data["connections"]:
        assert len(connection) == 4
        for endpoint in connection[:2]:
            if endpoint.startswith("$"):
                continue
            part_id, separator, pin = endpoint.partition(":")
            assert separator and pin and part_id in known, endpoint


def test_three_expanders_have_distinct_addresses_and_stable_channels():
    data = diagram()
    assert address(data, "room_relay_expander") == 0x20
    assert address(data, "haven_relay_expander") == 0x21
    assert address(data, "command_input_expander") == 0x22
    for part_id in ("room_relay_expander", "haven_relay_expander", "command_input_expander"):
        assert other_endpoint(data, f"{part_id}:RESET") == "esp:3V3"

    # The salon remains on its historical GPIO. Only fan and pump move to the
    # existing room expander, freeing D25 and RX2 for Haven's two servos.
    assert wire(data, "esp:D2", "r1:1")
    assert wire(data, "room_relay_expander:GPB1", "r2:1")
    assert wire(data, "room_relay_expander:GPB2", "pump_relay:IN")
    assert wire(data, "device_shades_servo:PWM", "esp:RX2")
    assert wire(data, "device_gate_servo:PWM", "esp:D25")

    # Eleven digital Haven outputs use channels 0..10 in catalog order.
    channel = 0
    for device in CATALOG["devices"]:
        if device["output"] == "servo":
            continue
        pin = f"GPA{channel}" if channel < 8 else f"GPB{channel - 8}"
        load = (f"device_{device['id']}_relay:IN" if device["output"] == "relay"
                else f"device_{device['id']}_resistor:1")
        assert wire(data, f"haven_relay_expander:{pin}", load), device["id"]
        channel += 1
    assert channel == 11


def test_wokwi_config_declares_three_isolated_chip_instances():
    config = (PROJECT / "wokwi.toml").read_text(encoding="utf-8")
    for name in ("room-mcp23017", "haven-mcp23017", "command-mcp23017"):
        assert f'name = "{name}"' in config
        assert f'binary = "{name}.wasm"' in config


def test_shared_firmware_keeps_legacy_and_haven_mqtt_isolated():
    source = firmware()
    assert 'String("iot/") + GROUP_ID' in source
    assert 'String("haven/") + HAVEN_GROUP_ID' in source
    assert "WiFiClientSecure legacyNet;" in source
    assert "WiFiClient havenNet;" in source
    assert "MQTTClient legacyMqtt(1024);" in source
    assert "MQTTClient havenMqtt(2048);" in source
    assert "legacyMqtt.begin(MQTT_HOST, MQTT_PORT, legacyNet);" in source
    assert "havenMqtt.begin(HAVEN_MQTT_HOST, HAVEN_MQTT_PORT, havenNet);" in source
    assert "legacyMqtt.connect(DEVICE_ID, MQTT_USER, MQTT_PASS)" in source
    assert "havenMqtt.connect(havenClientId.c_str(), HAVEN_MQTT_USER, HAVEN_MQTT_PASSWORD)" in source
    assert "#define HAVEN_MQTT_HOST MQTT_HOST" not in source
    assert "String pendingCmd, pendingCards;" in source
    assert "String pendingHavenCmd;" in source
    assert "void onMessage(String &t, String &payload)" in source
    assert "void onHavenMessage(String &topicName, String &payload)" in source
    assert "handleCommand(p);" in source
    assert "handleHavenCommand(p);" in source


def test_shared_firmware_matches_the_allocated_gpio_and_relay_channels():
    source = firmware()
    assert "const int PIN_LED = 2, PIN_SERVO = 13, PIN_BUZZER = 14;" in source
    assert "const int PIN_RFID_SS = 5, PIN_RFID_RST = 22;" in source
    assert "PIN_BTN_MODE = 21" in source
    assert "const int ROOM_I2C_SDA = 17, ROOM_I2C_SCL = 15;" in source
    assert "const int HAVEN_SHADES_PIN = 16;" in source
    assert "const int HAVEN_GATE_PIN = 25;" in source
    assert "roomRelay.begin_I2C(0x20)" in source
    assert "havenRelay.begin_I2C(0x21)" in source
    assert "commandInputs.begin_I2C(0x22)" in source
    assert "const int auxChannels[2] = {9, 10};" in source
    assert "const bool auxValues[2] = {fanOn, pumpOn};" in source
    assert "if (roomIndex > 0 && !roomRelayReady)" in source
    assert "digitalWrite(PIN_FAN" not in source
    assert "digitalWrite(PIN_PUMP" not in source
    assert "pinMode(PIN_FAN" not in source
    assert "pinMode(PIN_PUMP" not in source

    # Every catalog device and actuator remains represented in the shared
    # firmware, without reusing the legacy topic namespace.
    for device in CATALOG["devices"]:
        assert f'"{device["id"]}"' in source
        assert f'"{device["actuator"]}"' in source


def test_shared_haven_commands_are_validated_and_use_qos1():
    source = firmware()
    # A command carrying both identifiers must not select different devices.
    assert "if (deviceId.length() > 0 && deviceMatch < 0) return -1;" in source
    assert "if (actuator.length() > 0 && actuatorMatch < 0) return -1;" in source
    assert (
        "if (deviceMatch >= 0 && actuatorMatch >= 0 && "
        "deviceMatch != actuatorMatch) return -1;"
    ) in source
    assert "havenMqtt.subscribe(havenTopic(\"commands\"), 1);" in source
    assert "havenMqtt.publish(havenTopic(leaf), output, retained, 1);" in source
    # Remote and timed door commands must be reflected in Haven telemetry too.
    assert (
        'values["door_open"] = '
        "(s.doorOpen || doorCommandOpen || doorUntil != 0) ? 1 : 0;"
    ) in source
