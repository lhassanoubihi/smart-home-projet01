"""Contrats statiques du diagramme Wokwi et du firmware, sans outil Arduino.

Ces tests ne remplacent pas la compilation ou une simulation Wokwi : ils vérifient
uniquement que le JSON et les identifiants partagés restent cohérents.
"""
import json
from pathlib import Path

from simulator.device_sim import ROOM_LIGHT_ACTUATORS


ROOT = Path(__file__).resolve().parents[1]
DIAGRAM = ROOT / "firmware" / "diagram.json"
FIRMWARE = ROOT / "firmware" / "sketch.ino"


def diagram():
    return json.loads(DIAGRAM.read_text(encoding="utf-8"))


def test_diagram_has_unique_parts_and_known_connection_endpoints():
    data = diagram()
    part_ids = [part["id"] for part in data["parts"]]
    assert len(part_ids) == len(set(part_ids))
    known_parts = set(part_ids)
    for connection in data["connections"]:
        assert len(connection) == 4
        for endpoint in connection[:2]:
            if endpoint.startswith("$"):
                continue
            part_id, separator, pin = endpoint.partition(":")
            assert separator and pin, endpoint
            assert part_id in known_parts, endpoint


def test_diagram_has_nine_independent_relay_channels_and_low_voltage_loads():
    data = diagram()
    connections = data["connections"]
    chip_pins = {
        "VDD", "GND", "SDA", "SCL", "A0", "A1", "A2", "RESET",
        *(f"GPA{index}" for index in range(8)), "GPB0",
    }
    relay_pins = {"VCC", "GND", "IN", "COM", "NO"}
    for connection in connections:
        for endpoint in connection[:2]:
            part_id, _, pin = endpoint.partition(":")
            if part_id == "room_relay_expander":
                assert pin in chip_pins, endpoint
            elif part_id.startswith("room_relay_"):
                assert pin in relay_pins, endpoint
            elif part_id.startswith("room_resistor_"):
                assert pin in {"1", "2"}, endpoint
            elif part_id.startswith("room_led_"):
                assert pin in {"A", "C"}, endpoint
    # Aliases du connecteur wokwi-esp32-devkit-v1 : GPIO17=TX2, GPIO15=D15.
    assert ["esp:TX2", "room_relay_expander:SDA", "blue", []] in connections
    assert ["esp:D15", "room_relay_expander:SCL", "yellow", []] in connections
    expected_channels = [
        ("cuisine", "GPA0"),
        ("salle_de_bain", "GPA1"),
        ("entree", "GPA2"),
        ("chambre", "GPA3"),
        ("bureau", "GPA4"),
        ("gite", "GPA5"),
        ("garage", "GPA6"),
        ("jardin", "GPA7"),
        ("piscine", "GPB0"),
    ]
    for slug, chip_pin in expected_channels:
        relay = f"room_relay_{slug}"
        resistor = f"room_resistor_{slug}"
        led = f"room_led_{slug}"
        assert [f"room_relay_expander:{chip_pin}", f"{relay}:IN", "green", []] in connections
        for endpoint in (
            f"{relay}:VCC", f"{relay}:GND", f"{relay}:COM",
            f"{relay}:NO", f"{resistor}:1", f"{resistor}:2",
            f"{led}:A", f"{led}:C",
        ):
            assert any(endpoint in connection[:2] for connection in connections), endpoint
    for part in data["parts"]:
        if part["id"].startswith("room_relay_") and part["id"] != "room_relay_expander":
            # Le firmware écrit HIGH pour allumer : les relais doivent être
            # actifs au niveau haut, pas en logique active-bas.
            assert part["attrs"]["transistor"] == "npn", part["id"]
    assert "roomLights[index] ? HIGH : LOW" in FIRMWARE.read_text(encoding="utf-8")
    assert data.get("dependencies", {}).get("chip-mcp23017") == (
        "github:mohankumargupta/wokwi-mcp23017@v0.0.1"
    )


def test_firmware_and_simulator_share_the_ten_room_actuator_names():
    source = FIRMWARE.read_text(encoding="utf-8")
    for actuator in ROOM_LIGHT_ACTUATORS:
        assert f'"{actuator}"' in source, actuator
    libraries = (ROOT / "firmware" / "libraries.txt").read_text(encoding="utf-8")
    library_names = libraries.splitlines()
    assert "Adafruit MCP23017 Arduino Library" in library_names
    assert "Adafruit MCP23017 Library" not in library_names
    assert "Adafruit BusIO" in library_names
