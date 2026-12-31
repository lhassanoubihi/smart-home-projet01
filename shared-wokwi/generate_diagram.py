#!/usr/bin/env python3
"""Build the single-ESP32 Wokwi diagram from the two source diagrams.

The files in ``firmware/`` and ``haven/wokwi/`` remain source references. The
active project is ``shared-wokwi/``. The legacy salon stays on GPIO2; fan and
pump move to the existing room-relay expander. Haven's eleven digital outputs
move to a third MCP23017, while its two servos use the freed PWM-capable pins.
The legacy button expander moves to 0x22 so Haven can use 0x21.
"""
from __future__ import annotations

from copy import deepcopy
import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
LEGACY_PATH = ROOT / "firmware" / "diagram.json"
HAVEN_PATH = ROOT / "haven" / "wokwi" / "diagram.json"
CATALOG_PATH = ROOT / "haven" / "config" / "catalog.json"
OUTPUT = ROOT / "shared-wokwi" / "diagram.json"

# Pin names exposed by wokwi/wokwi-boards boards/esp32-devkit-v1/board.json.
BOARD_PINS = {
    "EN", "VN", "VP", "D34", "D35", "D32", "D33", "D25", "D26", "D27",
    "D14", "D12", "D13", "GND.2", "VIN", "3V3", "GND.1", "D15", "D2",
    "D4", "RX2", "TX2", "D5", "D18", "D19", "D21", "RX0", "TX0", "D22",
    "D23",
}
EXPANDER_PINS = {
    "VDD", "GND", "SDA", "SCL", "A0", "A1", "A2", "RESET", "INTA", "INTB",
    *(f"GPA{index}" for index in range(8)),
    *(f"GPB{index}" for index in range(8)),
}
EXPANDER_CHIP_TYPES = {
    "room_relay_expander": "chip-room-mcp23017",
    "haven_relay_expander": "chip-haven-mcp23017",
    "command_input_expander": "chip-command-mcp23017",
}


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def replace_endpoint(items: list[list[Any]], old: str, new: str) -> None:
    """Replace exactly one endpoint while preserving the other side of the wire."""
    matches = [
        (connection, index)
        for connection in items
        for index in (0, 1)
        if connection[index] == old
    ]
    require(len(matches) == 1, f"expected one {old!r} endpoint, found {len(matches)}")
    connection, index = matches[0]
    connection[index] = new


def replace_address_pin(
    items: list[list[Any]], part_id: str, pin: str, old: str, new: str
) -> None:
    """Change the power endpoint of an address-pin wire, not the chip endpoint."""
    target = f"{part_id}:{pin}"
    matches = [
        (connection, 1 - index)
        for connection in items
        for index in (0, 1)
        if connection[index] == target and connection[1 - index] == old
    ]
    require(len(matches) == 1, f"expected one {target} wire from {old}")
    connection, power_index = matches[0]
    connection[power_index] = new


def channel_pin(channel: int) -> str:
    return f"GPA{channel}" if channel < 8 else f"GPB{channel - 8}"


def other_endpoint(connections: list[list[Any]], endpoint: str) -> str:
    matches = [
        connection[1 - index]
        for connection in connections
        for index in (0, 1)
        if connection[index] == endpoint
    ]
    require(len(matches) == 1, f"expected one wire for {endpoint}, found {len(matches)}")
    return matches[0]


def address_from_diagram(connections: list[list[Any]], part_id: str) -> int:
    address = 0x20
    for bit, pin in enumerate(("A0", "A1", "A2")):
        power = other_endpoint(connections, f"{part_id}:{pin}")
        require(power in {"esp:3V3", "esp:GND.1", "esp:GND.2"}, f"floating {part_id}:{pin}")
        if power == "esp:3V3":
            address |= 1 << bit
    return address


def build_diagram() -> dict[str, Any]:
    legacy = json.loads(LEGACY_PATH.read_text(encoding="utf-8"))
    haven = json.loads(HAVEN_PATH.read_text(encoding="utf-8"))
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))

    parts = deepcopy(legacy["parts"])
    connections = deepcopy(legacy["connections"])
    for part in parts:
        if part["id"] in EXPANDER_CHIP_TYPES:
            part["type"] = EXPANDER_CHIP_TYPES[part["id"]]

    # Keep the historical salon LED on D2. Only fan (D25) and pump (RX2) need
    # to move: their pins are reused by the Haven gate servo and shades servo.
    replace_endpoint(connections, "esp:D25", "room_relay_expander:GPB1")
    replace_endpoint(connections, "esp:RX2", "room_relay_expander:GPB2")

    # MCP23017 address bits are A0 (LSB), A1, A2 (MSB):
    # roomRelay=0x20, Haven=0x21, command inputs=0x22.
    replace_address_pin(connections, "command_input_expander", "A0", "esp:3V3", "esp:GND.2")
    replace_address_pin(connections, "command_input_expander", "A1", "esp:GND.2", "esp:3V3")

    parts.append({
        "type": EXPANDER_CHIP_TYPES["haven_relay_expander"],
        "id": "haven_relay_expander",
        "left": 1500,
        "top": -700,
        "attrs": {"label": "MCP23017 - Haven"},
    })
    for source, pin, color in (
        ("esp:TX2", "SDA", "blue"),
        ("esp:D15", "SCL", "yellow"),
        ("esp:3V3", "VDD", "red"),
        ("esp:3V3", "RESET", "red"),
        ("esp:GND.2", "GND", "black"),
        ("esp:3V3", "A0", "red"),
        ("esp:GND.2", "A1", "black"),
        ("esp:GND.2", "A2", "black"),
    ):
        connections.append([source, f"haven_relay_expander:{pin}", color, []])

    # Assign channels in catalog order. The two servo devices are excluded;
    # eleven digital Haven outputs fit on channels 0..10.
    channel_by_device: dict[str, int] = {}
    next_channel = 0
    for device in catalog["devices"]:
        if device["output"] != "servo":
            channel_by_device[device["id"]] = next_channel
            next_channel += 1
    require(next_channel == 11, "Haven digital output count changed")

    pin_map: dict[str, str] = {}
    for device in catalog["devices"]:
        device_id = device["id"]
        original = device.get("wokwiPin", device["pin"])
        if device_id == "shades":
            # GPIO16 is exposed as RX2 on this Wokwi board; pump moved away.
            replacement = "esp:RX2"
        elif device_id == "gate":
            # GPIO25 is exposed as D25; fan moved away.
            replacement = "esp:D25"
        else:
            replacement = f"haven_relay_expander:{channel_pin(channel_by_device[device_id])}"
        require(original not in pin_map, f"duplicate source pin {original}")
        pin_map[original] = replacement
    require(len(pin_map) == 13, "Haven device pin map is incomplete")

    # The eight sensors are the same physical sensors in this one house. Copy
    # only Haven's actuator parts, not a second ESP32 or duplicate sensors.
    for part in haven["parts"]:
        if part["id"].startswith("device_"):
            copied = deepcopy(part)
            copied["left"] = part.get("left", 0) + 1800
            copied["top"] = part.get("top", 0)
            parts.append(copied)

    for connection in haven["connections"]:
        if not any(endpoint.split(":", 1)[0].startswith("device_") for endpoint in connection[:2]):
            continue
        copied = deepcopy(connection)
        for index in (0, 1):
            endpoint = copied[index]
            if not endpoint.startswith("esp:"):
                continue
            pin = endpoint.split(":", 1)[1]
            if pin in pin_map:
                copied[index] = pin_map[pin]
        connections.append(copied)

    # Explicit external pull-ups make the shared I2C bus valid on hardware as
    # well as in simulation. Multiple wires on one net are intentional here.
    for part_id, left, top, value in (
        ("i2c_sda_pullup", 1050, 520, "4700"),
        ("i2c_scl_pullup", 1200, 520, "4700"),
    ):
        parts.append({
            "type": "wokwi-resistor",
            "id": part_id,
            "left": left,
            "top": top,
            "attrs": {"value": value},
        })
    connections.extend([
        ["esp:TX2", "i2c_sda_pullup:1", "blue", []],
        ["i2c_sda_pullup:2", "esp:3V3", "red", []],
        ["esp:D15", "i2c_scl_pullup:1", "yellow", []],
        ["i2c_scl_pullup:2", "esp:3V3", "red", []],
    ])

    part_ids = [part["id"] for part in parts]
    require(len(part_ids) == len(set(part_ids)), "duplicate Wokwi part IDs")
    require(sum(part["type"] == "wokwi-esp32-devkit-v1" for part in parts) == 1,
            "the diagram must contain exactly one ESP32")
    known = set(part_ids)
    for connection in connections:
        require(len(connection) == 4, f"invalid connection: {connection}")
        for endpoint in connection[:2]:
            if endpoint.startswith("$"):
                continue
            part_id, separator, pin = endpoint.partition(":")
            require(bool(separator and pin and part_id in known), f"unknown endpoint: {endpoint}")
            if part_id == "esp":
                require(pin in BOARD_PINS, f"invalid ESP32 board pin: {endpoint}")
            if part_id.endswith("_expander"):
                require(pin in EXPANDER_PINS, f"invalid MCP23017 pin: {endpoint}")

    expected_addresses = {
        "room_relay_expander": 0x20,
        "haven_relay_expander": 0x21,
        "command_input_expander": 0x22,
    }
    for part_id, expected in expected_addresses.items():
        actual = address_from_diagram(connections, part_id)
        require(actual == expected, f"{part_id}: expected {expected:#x}, got {actual:#x}")
        reset = other_endpoint(connections, f"{part_id}:RESET")
        require(reset == "esp:3V3", f"{part_id}:RESET must be tied high")

    require(not any(endpoint in {"esp:D16", "esp:D17"} for connection in connections
                    for endpoint in connection[:2]), "RX2/TX2 aliases are required")
    dependencies = deepcopy(legacy.get("dependencies", {}))
    dependencies.pop("chip-mcp23017", None)
    return {
        "version": 1,
        "author": "Shared Smart Home - one ESP32",
        "editor": "wokwi",
        "parts": parts,
        "connections": connections,
        "dependencies": dependencies,
    }


def main() -> None:
    result = build_diagram()
    OUTPUT.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {OUTPUT} ({len(result['parts'])} parts, {len(result['connections'])} connections, one ESP32)")


if __name__ == "__main__":
    main()
