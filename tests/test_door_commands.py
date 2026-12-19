"""Contrats locaux de la porte, sans broker ni matériel."""
import time

from simulator.device_sim import Device


def make_device():
    device = Device()
    device.published = []
    device.publish = lambda leaf, payload, retain=False: device.published.append((leaf, payload))
    return device


def command(device, command_id, value):
    device.command({"id": command_id, "actuator": "door", "value": value, "ts": int(time.time())})


def telemetry(device):
    return next(payload for leaf, payload in reversed(device.published) if leaf == "telemetry")


def test_remote_door_open_stays_open_and_close_is_independent_of_buzzer():
    device = make_device()
    device.buzzer = True
    command(device, "door-open", "open")
    assert device.door_command_open is True
    assert telemetry(device)["actuators"]["door"] is True
    assert telemetry(device)["values"]["door_open"] == 1
    assert device.buzzer is True

    # Le temps ne referme pas une porte ouverte par une commande distante.
    device.door_until = time.time() - 1
    assert device.door_command_open is True

    command(device, "door-close", "closed")
    assert device.door_command_open is False
    assert telemetry(device)["actuators"]["door"] is False
    assert telemetry(device)["values"]["door_open"] == 0
    assert device.buzzer is True


def test_close_does_not_hide_a_physically_open_contact():
    device = make_device()
    device.values["door_open"] = 1
    device.door_command_open = True
    command(device, "door-close", "closed")
    assert device.door_command_open is False
    assert telemetry(device)["actuators"]["door"] is True
    assert telemetry(device)["values"]["door_open"] == 1


def test_badge_keeps_its_temporary_access_behavior():
    device = make_device()
    assert device.badge("01:02:03:04") is True
    assert device.door_command_open is False
    assert device.door_until > time.time()
