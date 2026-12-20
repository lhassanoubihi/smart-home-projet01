"""Regression tests for the clickable Wokwi command panel.

The static checks validate the JSON/firmware contract. The Device checks exercise
the Python reference model only; they do not execute the Arduino sketch or Wokwi.
"""
import json
from pathlib import Path

from simulator.device_sim import Device, LOCAL_BUTTON_ACTUATORS


ROOT = Path(__file__).resolve().parents[1]
# actuator, MCP23017 pin, Adafruit channel. GPA7/GPB7 are intentionally
# unused by this 14-button panel; they remain available on the physical chip.
EXPECTED_BUTTONS = [
    ("light_salon", "GPA0", 0),
    ("light_cuisine", "GPA1", 1),
    ("light_salle_de_bain", "GPA2", 2),
    ("light_entree", "GPA3", 3),
    ("light_chambre", "GPA4", 4),
    ("light_bureau", "GPA5", 5),
    ("light_gite", "GPA6", 6),
    ("light_garage", "GPB0", 8),
    ("light_jardin", "GPB1", 9),
    ("light_piscine", "GPB2", 10),
    ("fan", "GPB3", 11),
    ("door", "GPB4", 12),
    ("buzzer", "GPB5", 13),
    ("pump", "GPB6", 14),
]


def diagram():
    return json.loads((ROOT / "firmware" / "diagram.json").read_text(encoding="utf-8"))


def firmware():
    return (ROOT / "firmware" / "sketch.ino").read_text(encoding="utf-8")


def make_device():
    device = Device()
    device.published = []
    device.publish = lambda leaf, payload, retain=False: device.published.append((leaf, payload))
    return device


def telemetry(device):
    return next(payload for leaf, payload in reversed(device.published) if leaf == "telemetry")


def test_wokwi_panel_has_one_debounced_input_per_actuator():
    data = diagram()
    connections = data["connections"]
    parts = {part["id"]: part for part in data["parts"]}
    source = firmware()
    assert tuple(item[0] for item in EXPECTED_BUTTONS) == LOCAL_BUTTON_ACTUATORS
    assert len({item[1] for item in EXPECTED_BUTTONS}) == len(EXPECTED_BUTTONS)
    assert len({item[2] for item in EXPECTED_BUTTONS}) == len(EXPECTED_BUTTONS)

    for actuator, chip_pin, channel in EXPECTED_BUTTONS:
        part_id = "cmd_" + actuator
        assert parts[part_id]["type"] == "wokwi-pushbutton"
        assert parts[part_id]["attrs"]["label"]
        assert parts[part_id]["attrs"]["bounce"] == "0"
        assert [f"command_input_expander:{chip_pin}", f"{part_id}:1.l", "green", []] in connections
        assert [f"{part_id}:2.l", "esp:GND.2", "black", []] in connections
        assert f'{{"{actuator}", {channel}}}' in source, actuator

    assert "Adafruit_MCP23X17 roomRelay" in source
    assert "Adafruit_MCP23X17 commandInputs" in source
    assert "commandInputs.begin_I2C(0x21)" in source
    assert "roomRelay.begin_I2C(0x20)" in source
    assert "commandInputs.pinMode(LOCAL_BUTTONS[i].channel, INPUT_PULLUP)" in source
    assert "commandInputs.readGPIO(0)" in source
    assert "commandInputs.readGPIO(1)" in source
    assert "bool sample = (port & mask) == 0" in source
    assert "LOCAL_BUTTON_DEBOUNCE_MS = 30" in source
    assert "pollLocalButtons();" in source
    # The historical mode button remains independent of the new panel.
    assert ["btn:1.l", "esp:D21", "green", []] in connections
    assert "GPA7" not in {item[1] for item in EXPECTED_BUTTONS}
    assert "GPB7" not in {item[1] for item in EXPECTED_BUTTONS}


def test_second_expander_has_distinct_address_and_shared_i2c_bus():
    connections = diagram()["connections"]
    for connection in (
        ["esp:TX2", "command_input_expander:SDA", "blue", []],
        ["esp:D15", "command_input_expander:SCL", "yellow", []],
        ["esp:3V3", "command_input_expander:VDD", "red", []],
        ["esp:3V3", "command_input_expander:RESET", "red", []],
        ["esp:3V3", "room_relay_expander:RESET", "red", []],
        ["esp:GND.2", "command_input_expander:GND", "black", []],
        ["esp:3V3", "command_input_expander:A0", "red", []],
        ["esp:GND.2", "command_input_expander:A1", "black", []],
        ["esp:GND.2", "command_input_expander:A2", "black", []],
    ):
        assert connection in connections


def test_esp32_connector_aliases_match_the_selected_wokwi_board():
    connections = diagram()["connections"]
    endpoints = {endpoint for connection in connections for endpoint in connection[:2]}
    assert "soil:SIG" in endpoints
    assert ["soil:SIG", "esp:VP", "green", []] in connections
    assert next(part for part in diagram()["parts"] if part["id"] == "soil")["type"] == "wokwi-potentiometer"
    assert ["pm25:AOUT", "esp:VN", "green", []] in connections
    assert ["pump_relay:IN", "esp:RX2", "green", []] in connections
    assert not endpoints.intersection({
        "esp:D16", "esp:D17", "esp:D24", "esp:D36", "esp:D39",
        "esp:GND.3", "esp:GND.4",
    })


def test_every_local_button_toggles_and_publishes_its_state():
    for actuator in LOCAL_BUTTON_ACTUATORS:
        device = make_device()
        device.press_local(actuator)
        assert telemetry(device)["actuators"][actuator] is True, actuator
        if actuator == "light_salon":
            assert device.led is True

        device.press_local(actuator)
        assert telemetry(device)["actuators"][actuator] is False, actuator
        if actuator == "light_salon":
            assert device.led is False


def test_local_presses_use_unique_ids_without_network_expiry():
    device = make_device()
    commands = []
    original_command = device.command

    def capture(command):
        commands.append(command)
        return original_command(command)

    device.command = capture
    device.press_local("light_cuisine")
    device.press_local("light_cuisine")
    assert len(commands) == 2
    assert commands[0]["id"] != commands[1]["id"]
    assert all("ts" not in command for command in commands)
    assert all(command["actuator"] == "light_cuisine" for command in commands)


def test_local_fan_cannot_override_an_active_gas_alarm():
    device = make_device()
    device.gas_alarm = True
    device.fan = True
    device.press_local("fan")
    assert device.fan is True
    acknowledgements = [payload for leaf, payload in device.published if leaf == "ack"]
    assert acknowledgements[-1]["status"] == "rejected"


def test_local_door_close_does_not_hide_physical_contact():
    device = make_device()
    device.values["door_open"] = 1
    device.press_local("door")
    assert device.door_command_open is True
    device.press_local("door")
    assert device.door_command_open is False
    assert telemetry(device)["actuators"]["door"] is True
