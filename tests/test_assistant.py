"""Contrats de l'assistant sans broker, base ou clé Gemini."""
import json
import urllib.request

import pytest

from backend.assistant import (
    COMMAND_CATALOG,
    AssistantError,
    CommandDenied,
    answer_message,
    catalog_for_user,
    parse_assistant,
)


ADMIN = {"id": 1, "username": "admin", "role": "admin"}
INVITE = {"id": 2, "username": "invite", "role": "invite"}
FEATURES = {"garden": True, "air_quality": True, "voice_assistant": True}


def snapshot():
    return {
        "device": {
            "online": True,
            "state": {"mode": "manual", "actuators": {"door": "closed", "pump": "off"}},
        },
        "measurements": {
            "temperature": {"value": 23.4, "unit": "°C"},
            "humidity": {"value": 47, "unit": "%"},
            "door_open": {"value": 0, "unit": "bool"},
            "presence": {"value": 1, "unit": "bool"},
        },
    }


@pytest.mark.parametrize("phrase,value", [
    ("Ouvre la porte", "open"),
    ("Peux-tu fermer la porte ?", "closed"),
    ("Ferme la porte d’entrée", "closed"),
])
def test_door_intents_are_explicit_and_accent_safe(phrase, value):
    assert parse_assistant(phrase) == [{"actuator": "door", "value": value}]


@pytest.mark.parametrize("phrase,expected", [
    ("Allume la lumière", {"actuator": "led", "value": "on"}),
    ("Éteins la ventilation", {"actuator": "fan", "value": "off"}),
    ("Lance l’arrosage", {"actuator": "pump", "value": "on"}),
    ("Arrête l’arrosage", {"actuator": "pump", "value": "off"}),
    ("Active l’alarme", {"actuator": "buzzer", "value": "on"}),
    ("Mets la maison en mode automatique", {"actuator": "mode", "value": "auto"}),
])
def test_every_actuator_family_is_recognized(phrase, expected):
    assert parse_assistant(phrase) == [expected]


def test_questions_do_not_become_commands_and_multiple_actions_are_kept():
    assert parse_assistant("La porte est-elle ouverte ?") == []
    assert parse_assistant("La ventilation est active ?") == []
    assert parse_assistant("L’alarme est active ?") == []
    assert parse_assistant("Peux-tu me dire si la ventilation est active ?") == []
    assert parse_assistant("Je voudrais savoir si la porte est ouverte ?") == []
    assert parse_assistant("Quelle est la température actuelle ?") == []
    multiple = parse_assistant("Allume la lumière et ouvre la porte")
    assert len(multiple) == 2
    assert {(item["actuator"], item["value"]) for item in multiple} == {("led", "on"), ("door", "open")}


@pytest.mark.parametrize("phrase", [
    "Peux-tu m'expliquer comment allumer la lumière ?",
    "Je voudrais savoir comment allumer la lumière",
    "Peux-tu me dire si la ventilation est active ?",
])
def test_explanatory_questions_never_become_commands(phrase):
    assert parse_assistant(phrase) == []


@pytest.mark.parametrize("phrase", [
    "Ouvre la porte puis ferme la porte",
    "Allume la lumière puis éteins la lumière",
])
def test_contradictory_commands_are_rejected(phrase):
    with pytest.raises(AssistantError, match="contradictoires"):
        parse_assistant(phrase)


def test_lock_aliases_are_explicit_door_commands():
    assert parse_assistant("Verrouille la porte") == [{"actuator": "door", "value": "closed"}]
    assert parse_assistant("Deverrouille la porte") == [{"actuator": "door", "value": "open"}]


def test_catalog_is_exhaustive_and_permissions_are_enforced():
    assert len(COMMAND_CATALOG) == 12
    assert {(item["actuator"], item["value"]) for item in COMMAND_CATALOG} == {
        (actuator, value)
        for actuator, values in {
            "led": {"on", "off"}, "fan": {"on", "off"}, "buzzer": {"on", "off"},
            "door": {"open", "closed"}, "mode": {"auto", "manual"}, "pump": {"on", "off"},
        }.items()
        for value in values
    }
    catalog = catalog_for_user(INVITE, FEATURES)
    assert next(item for item in catalog["commands"] if item["actuator"] == "door" and item["value"] == "open")["allowed"] is False
    with pytest.raises(CommandDenied):
        answer_message("Ouvre la porte", snapshot(), INVITE, FEATURES, api_key="")
    with pytest.raises(CommandDenied):
        answer_message("Lance l’arrosage", snapshot(), ADMIN, {**FEATURES, "garden": False}, api_key="")


def test_demo_only_scenario_never_falls_through_to_a_real_command():
    with pytest.raises(AssistantError):
        parse_assistant("Active le scénario Alerte air", demo=False)
    assert parse_assistant("Active le scénario Alerte air", demo=True) == [{"type": "scenario", "id": "alerteAir"}]


def test_grounded_fallback_and_key_never_leaks_into_response():
    result = answer_message("Quelle est la température actuelle ?", snapshot(), ADMIN, FEATURES, api_key="")
    assert result["provider"] == "local"
    assert result["actions"] == []
    assert "23.4 °C" in result["reply"]
    serialized = json.dumps(result)
    assert result["gemini_configured"] is False
    assert "api_key" not in serialized
    assert "GEMINI_API_KEY" not in serialized


def test_house_questions_handle_french_presence_and_invalid_booleans():
    occupied = answer_message("La maison est-elle occupée ?", snapshot(), ADMIN, FEATURES, api_key="")
    assert "Présence détectée : oui" in occupied["reply"]
    invalid_snapshot = snapshot()
    invalid_snapshot["measurements"]["presence"]["value"] = "not-a-boolean"
    invalid = answer_message("La maison est-elle occupée ?", invalid_snapshot, ADMIN, FEATURES, api_key="")
    assert "Présence : mesure indisponible" in invalid["reply"]


def test_door_action_is_returned_for_the_existing_mqtt_command_pipeline():
    result = answer_message("Ouvre la porte", snapshot(), ADMIN, FEATURES, api_key="")
    assert result["action"] == {"actuator": "door", "value": "open"}
    assert result["provider"] == "local"
    assert "transmets" in result["reply"]


def test_gemini_proxy_uses_server_header_and_never_returns_the_key(monkeypatch):
    secret = "test-only-secret"
    captured = {}

    class Response:
        def __enter__(self):
            return self

        def __exit__(self, *_):
            return False

        def read(self):
            return json.dumps({"candidates": [{"content": {"parts": [{"text": "Il fait 23,4 °C."}]}}]}).encode()

    def fake_urlopen(request, timeout):
        captured["url"] = request.full_url
        captured["key"] = request.headers.get("X-goog-api-key")
        captured["timeout"] = timeout
        return Response()

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    result = answer_message("Quelle est la température ?", snapshot(), ADMIN, FEATURES, api_key=secret)
    assert result["provider"] == "gemini"
    assert result["reply"] == "Il fait 23,4 °C."
    assert captured["key"] == secret
    assert secret not in captured["url"]
    assert secret not in json.dumps(result)
    assert captured["timeout"] == 15
