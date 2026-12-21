#!/usr/bin/env python3
"""Generate the standalone Haven Wokwi diagram from config/catalog.json.

This script never reads or writes the historical firmware/diagram.json file.
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = json.loads((ROOT / "config" / "catalog.json").read_text(encoding="utf-8"))
OUTPUT = ROOT / "wokwi" / "diagram.json"

parts: list[dict] = [
    {"type": "wokwi-esp32-devkit-v1", "id": "esp", "left": 0, "top": 0, "attrs": {}}
]
connections: list[list] = [
    ["esp:TX0", "$serialMonitor:RX", "green", []],
    ["esp:RX0", "$serialMonitor:TX", "green", []],
]


def part(part_id: str, kind: str, left: int, top: int, attrs: dict | None = None) -> None:
    parts.append({"type": kind, "id": part_id, "left": left, "top": top, "attrs": attrs or {}})


def wire(source: str, destination: str, color: str = "green") -> None:
    connections.append([source, destination, color, []])


for index, sensor in enumerate(CATALOG["sensors"]):
    sensor_id = sensor["id"]
    part(sensor_id, sensor["wokwiType"], -520 + (index % 2) * 190, -520 + (index // 2) * 190)
    if sensor["type"] == "contact":
        wire(f"{sensor_id}:1", "esp:GND.1", "black")
        wire(f"{sensor_id}:2", f"esp:{sensor['signalPin']}")
        continue
    wire(f"{sensor_id}:VCC", f"esp:{sensor['supplyPin']}", "red")
    wire(f"{sensor_id}:GND", "esp:GND.1", "black")
    wire(f"{sensor_id}:{sensor['signalEndpoint']}", f"esp:{sensor['signalPin']}")
    if sensor.get("signalPin2"):
        wire(f"{sensor_id}:{sensor['signalEndpoint2']}", f"esp:{sensor['signalPin2']}")

for index, device in enumerate(CATALOG["devices"]):
    device_id = device["id"]
    left = 360 + (index % 2) * 250
    top = -520 + (index // 2) * 180
    # The ESP32 DevKit v1 exposes GPIO16/17 as RX2/TX2 in Wokwi.
    # Keep the firmware's logical D16/D17 names in the shared catalog while
    # using the board's actual connection names in the diagram.
    pin = device.get("wokwiPin", device["pin"])
    if device["output"] == "servo":
        servo_id = f"device_{device_id}_servo"
        part(servo_id, "wokwi-servo", left, top, {"label": device["name"]})
        wire(f"{servo_id}:PWM", f"esp:{pin}")
        wire(f"{servo_id}:V+", "esp:VIN", "red")
        wire(f"{servo_id}:GND", "esp:GND.2", "black")
        continue

    if device["output"] == "relay":
        load_id = f"device_{device_id}_relay"
        # Wokwi's npn relay simulation is active-high: HIGH connects COM to
        # NO, matching applyDevice()'s HIGH=on convention in sketch.ino.
        part(load_id, "wokwi-relay-module", left, top, {"transistor": "npn", "label": device["name"]})
        wire(f"esp:{pin}", f"{load_id}:IN")
        wire(f"{load_id}:VCC", "esp:VIN", "red")
        wire(f"{load_id}:GND", "esp:GND.1", "black")
        wire(f"{load_id}:COM", "esp:VIN", "red")
        resistor_id = f"device_{device_id}_resistor"
        led_id = f"device_{device_id}_led"
        part(resistor_id, "wokwi-resistor", left + 120, top + 80, {"value": "220"})
        part(led_id, "wokwi-led", left + 120, top + 160, {"color": "blue", "label": device["name"]})
        wire(f"{load_id}:NO", f"{resistor_id}:2", "orange")
        wire(f"{resistor_id}:1", f"{led_id}:A", "orange")
        wire(f"{led_id}:C", "esp:GND.1", "black")
        continue

    resistor_id = f"device_{device_id}_resistor"
    led_id = f"device_{device_id}_led"
    part(resistor_id, "wokwi-resistor", left, top, {"value": "220"})
    part(led_id, "wokwi-led", left + 120, top + 80, {"color": "white" if device_id != "pool" else "blue", "label": device["name"]})
    wire(f"esp:{pin}", f"{resistor_id}:1")
    wire(f"{resistor_id}:2", f"{led_id}:A")
    wire(f"{led_id}:C", "esp:GND.2", "black")

result = {
    "version": 1,
    "author": "Haven smart home",
    "editor": "wokwi",
    "parts": parts,
    "connections": connections,
    "dependencies": {},
}
OUTPUT.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"Wrote {OUTPUT} ({len(parts)} parts, {len(connections)} connections)")
