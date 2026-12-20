"""Contrats locaux de l'éclairage indépendant et du simulateur MQTT."""
import time
from pathlib import Path

import pytest

from backend.assistant import (
    ALL_COMMAND_CATALOG,
    AssistantError,
    CommandDenied,
    ROOM_LIGHTS,
    ROOM_LIGHT_ACTUATORS,
    answer_message,
    catalog_for_user,
    parse_assistant,
)
from simulator.device_sim import Device, ROOM_LIGHT_ACTUATORS as SIM_ROOM_LIGHTS


ADMIN = {"id": 1, "username": "admin", "role": "admin"}
INVITE = {"id": 2, "username": "invite", "role": "invite"}
FEATURES = {"garden": True, "air_quality": True, "voice_assistant": True}


def make_device():
    device = Device()
    device.published = []
    device.publish = lambda leaf, payload, retain=False: device.published.append((leaf, payload))
    return device


def command(device, actuator, value, command_id):
    device.command({
        "id": command_id, "actuator": actuator, "value": value,
        "ts": int(time.time()),
    })


def telemetry(device):
    return next(payload for leaf, payload in reversed(device.published) if leaf == "telemetry")


def test_every_room_actuator_is_independent_and_reported():
    device = make_device()
    assert set(SIM_ROOM_LIGHTS) == ROOM_LIGHT_ACTUATORS
    for index, actuator in enumerate(SIM_ROOM_LIGHTS):
        command(device, actuator, "on", f"room-{index}")
        assert device.room_lights[actuator] is True
        assert telemetry(device)["actuators"][actuator] is True

    # Le circuit historique et le salon restent synchronisés, sans éteindre les
    # autres zones lorsqu'un ancien client envoie encore `led`.
    command(device, "led", "off", "legacy-off")
    assert device.led is False
    assert device.room_lights["light_salon"] is False
    assert all(device.room_lights[name] for name in SIM_ROOM_LIGHTS if name != "light_salon")

    command(device, "light_salon", "on", "salon-on")
    assert device.led is True
    assert device.room_lights["light_salon"] is True


def test_room_commands_do_not_get_rewritten_by_automatic_salon_rule():
    device = make_device()
    command(device, "light_cuisine", "on", "cuisine-manual")
    device.manual = False
    device.last_motion = None
    device.values.update(light=20, presence=0)
    device.rules()
    assert device.room_lights["light_cuisine"] is True
    assert device.room_lights["light_salon"] is False


def test_assistant_recognizes_individual_and_multiple_rooms():
    for room in ROOM_LIGHTS:
        assert parse_assistant(f"Allume la lumière {room['phrase']}") == [
            {"actuator": room["actuator"], "value": "on"},
        ]
    assert parse_assistant("Allume la lumière de la cuisine") == [
        {"actuator": "light_cuisine", "value": "on"},
    ]
    assert parse_assistant("Éteins les lumières du salon et de la piscine") == [
        {"actuator": "light_salon", "value": "off"},
        {"actuator": "light_piscine", "value": "off"},
    ]
    assert {
        (item["actuator"], item["value"])
        for item in parse_assistant("Allume toutes les lumières")
    } == {(room, "on") for room in ROOM_LIGHT_ACTUATORS}
    assert parse_assistant("La cuisine est-elle éclairée ?") == []
    # Les noms de pièces ne doivent pas déclencher un autre équipement.
    assert parse_assistant("Éteins la lumière du jardin") == [
        {"actuator": "light_jardin", "value": "off"},
    ]
    assert parse_assistant("Éteins la lumière de l’entrée") == [
        {"actuator": "light_entree", "value": "off"},
    ]
    assert parse_assistant("Allume la lumière du salon et active la ventilation") == [
        {"actuator": "light_salon", "value": "on"},
        {"actuator": "fan", "value": "on"},
    ]
    assert parse_assistant("Allume la lumière du salon et éteins la ventilation") == [
        {"actuator": "light_salon", "value": "on"},
        {"actuator": "fan", "value": "off"},
    ]
    assert parse_assistant("Allume la lumière du salon et éteins la lumière de la cuisine") == [
        {"actuator": "light_salon", "value": "on"},
        {"actuator": "light_cuisine", "value": "off"},
    ]
    assert parse_assistant("Allume la lumière du salon et active la lumière") == [
        {"actuator": "light_salon", "value": "on"},
    ]
    assert len(ALL_COMMAND_CATALOG) == 32


def test_ambiguous_compound_commands_are_rejected_without_partial_actions():
    with pytest.raises(AssistantError):
        parse_assistant("Allume toutes les lumières sauf la cuisine")
    with pytest.raises(AssistantError):
        parse_assistant("Éteins toutes les lumières du salon")
    with pytest.raises(AssistantError):
        parse_assistant("Allume la lumière du salon et active la porte")
    with pytest.raises(AssistantError):
        parse_assistant("Allume la lumière du salon et danse")
    with pytest.raises(AssistantError):
        parse_assistant("Active le scénario Confort éteins la lumière")
    with pytest.raises(AssistantError):
        parse_assistant("Active le scénario Confort scénario Ventilation")
    with pytest.raises(AssistantError):
        parse_assistant("Allume la lumière du salon et la ventilation")
    with pytest.raises(AssistantError):
        parse_assistant("Allume la lumière du salon ventilation")
    with pytest.raises(AssistantError, match="contradictoires"):
        parse_assistant("Active le scénario Confort et éteins la lumière")
    with pytest.raises(AssistantError, match="contradictoires"):
        parse_assistant("Active le scénario Confort et éteins la lumière du salon")
    with pytest.raises(AssistantError, match="contradictoires"):
        parse_assistant("Active le scénario Confort et active la ventilation")
    # Les énumérations de pièces restent des commandes explicites valides.
    assert parse_assistant("Allume la lumière du salon et de la cuisine") == [
        {"actuator": "light_salon", "value": "on"},
        {"actuator": "light_cuisine", "value": "on"},
    ]


def test_invite_can_control_only_salon_and_catalog_marks_other_rooms_denied():
    catalog = catalog_for_user(INVITE, FEATURES)
    salon = next(item for item in catalog["commands"] if item["actuator"] == "light_salon")
    cuisine = next(item for item in catalog["commands"] if item["actuator"] == "light_cuisine")
    assert salon["allowed"] is True
    assert cuisine["allowed"] is False
    try:
        answer_message(
            "Allume la lumière de la cuisine", {"device": {}, "measurements": {}},
            INVITE, FEATURES, api_key="",
        )
    except CommandDenied:
        pass
    else:
        raise AssertionError("une invite ne doit pas commander la cuisine")
    try:
        answer_message(
            "Active le scénario Confort", {"device": {}, "measurements": {}},
            INVITE, FEATURES, api_key="",
        )
    except CommandDenied:
        pass
    else:
        raise AssertionError("un invite ne doit pas activer un scénario réservé aux autres rôles")


def test_compound_permission_is_checked_before_actions_are_returned():
    with pytest.raises(CommandDenied):
        answer_message(
            "Allume la lumière du salon et active la ventilation",
            {"device": {}, "measurements": {}}, INVITE, FEATURES, api_key="",
        )
    resident = {"id": 3, "username": "resident", "role": "resident"}
    with pytest.raises(CommandDenied):
        answer_message(
            "Allume la lumière du salon et lance l’arrosage",
            {"device": {}, "measurements": {}}, resident,
            {**FEATURES, "garden": False}, api_key="",
        )


def test_room_state_summary_does_not_invent_missing_zones():
    snapshot = {
        "device": {"online": True, "state": {"mode": "manual", "actuators": {"led": "on"}}},
        "measurements": {},
    }
    result = answer_message(
        "Quelles lumières sont allumées ?", snapshot, ADMIN, FEATURES, api_key="",
    )
    assert "Salon : allumée" in result["reply"]
    assert "Cuisine : éteinte" in result["reply"]

    snapshot["device"]["state"]["actuators"]["light_cuisine"] = "on"
    selected = answer_message(
        "La cuisine est-elle éclairée ?", snapshot, ADMIN, FEATURES, api_key="",
    )
    assert "Cuisine : allumée" in selected["reply"]


def test_legacy_static_clients_expose_the_same_room_catalog():
    root = Path(__file__).resolve().parents[1]
    source = (root / "backend/static/index.html").read_text(encoding="utf-8")
    mobile = (root / "mobile_app/lib/lighting.dart").read_text(encoding="utf-8")
    for room in ROOM_LIGHTS:
        assert room["actuator"] in source, room["actuator"]
        assert room["actuator"] in mobile, room["actuator"]
    assert "alias historique du salon" in source
    assert '["led","light_salon"]' in source
