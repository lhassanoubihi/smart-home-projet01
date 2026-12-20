"""Assistant maison : intentions locales sûres et proxy Gemini optionnel.

La clé Gemini n'est jamais lue par le frontend. Les commandes sont analysées
par du code local, puis autorisées avec les mêmes droits que /api/commands.
Gemini ne peut donc pas inventer une action non validée.
"""
from __future__ import annotations

import json
import logging
import math
import os
import re
import unicodedata
import urllib.error
import urllib.request
from typing import Any

log = logging.getLogger("smarthome.assistant")

ROOM_LIGHTS = (
    {"id": "salon", "label": "Salon", "actuator": "light_salon", "phrase": "du salon", "aliases": ("salon",)},
    {"id": "cuisine", "label": "Cuisine", "actuator": "light_cuisine", "phrase": "de la cuisine", "aliases": ("cuisine",)},
    {"id": "salleDeBain", "label": "Salle de bain", "actuator": "light_salle_de_bain", "phrase": "de la salle de bain", "aliases": ("salle de bain", "salle de bains")},
    {"id": "entree", "label": "Entrée", "actuator": "light_entree", "phrase": "de l’entrée", "aliases": ("entree",)},
    {"id": "chambre", "label": "Chambre", "actuator": "light_chambre", "phrase": "de la chambre", "aliases": ("chambre", "chambres")},
    {"id": "bureau", "label": "Bureau", "actuator": "light_bureau", "phrase": "du bureau", "aliases": ("bureau",)},
    {"id": "gite", "label": "Gîte", "actuator": "light_gite", "phrase": "du gîte", "aliases": ("gite",)},
    {"id": "garage", "label": "Garage", "actuator": "light_garage", "phrase": "du garage", "aliases": ("garage",)},
    {"id": "jardin", "label": "Jardin", "actuator": "light_jardin", "phrase": "du jardin", "aliases": ("jardin",)},
    {"id": "piscine", "label": "Piscine", "actuator": "light_piscine", "phrase": "de la piscine", "aliases": ("piscine",)},
)
ROOM_LIGHT_ACTUATORS = {room["actuator"] for room in ROOM_LIGHTS}

RIGHTS = {
    "admin": {"led", "fan", "buzzer", "door", "mode", "pump"} | ROOM_LIGHT_ACTUATORS,
    "resident": {"led", "fan", "buzzer", "door", "mode", "pump"} | ROOM_LIGHT_ACTUATORS,
    # Un invité conserve l’accès historique au salon, pas aux autres pièces.
    "invite": {"led", "light_salon"},
}
VALUES = {
    "led": {"on", "off"},
    "fan": {"on", "off"},
    "buzzer": {"on", "off"},
    "door": {"open", "closed"},
    "mode": {"auto", "manual"},
    "pump": {"on", "off"},
}
VALUES.update({actuator: {"on", "off"} for actuator in ROOM_LIGHT_ACTUATORS})

# Ce catalogue est volontairement exhaustif pour les actionneurs exposés par
# l'API. Les exemples sont aussi utilisés par le panneau vocal.
COMMAND_CATALOG = [
    {"actuator": "led", "value": "on", "label": "Allumer la lumière du salon", "example": "Allume la lumière", "feature": None},
    {"actuator": "led", "value": "off", "label": "Éteindre la lumière du salon", "example": "Éteins la lumière", "feature": None},
    {"actuator": "fan", "value": "on", "label": "Activer la ventilation", "example": "Active la ventilation", "feature": None},
    {"actuator": "fan", "value": "off", "label": "Arrêter la ventilation", "example": "Arrête la ventilation", "feature": None},
    {"actuator": "buzzer", "value": "on", "label": "Activer l’alarme sonore", "example": "Active l’alarme", "feature": None},
    {"actuator": "buzzer", "value": "off", "label": "Désactiver l’alarme sonore", "example": "Désactive l’alarme", "feature": None},
    {"actuator": "door", "value": "open", "label": "Ouvrir la porte d’entrée", "example": "Ouvre la porte", "feature": None},
    {"actuator": "door", "value": "closed", "label": "Fermer la porte d’entrée", "example": "Ferme la porte", "feature": None},
    {"actuator": "mode", "value": "auto", "label": "Passer en mode automatique", "example": "Mets la maison en mode automatique", "feature": None},
    {"actuator": "mode", "value": "manual", "label": "Passer en mode manuel", "example": "Mets la maison en mode manuel", "feature": None},
    {"actuator": "pump", "value": "on", "label": "Lancer l’arrosage", "example": "Lance l’arrosage", "feature": "garden"},
    {"actuator": "pump", "value": "off", "label": "Arrêter l’arrosage", "example": "Arrête l’arrosage", "feature": "garden"},
]

# Le catalogue historique reste intact pour les clients existants. Le catalogue
# complet exposé par l'API ajoute les deux états de chaque zone d'éclairage.
ROOM_COMMAND_CATALOG = [
    {
        "actuator": room["actuator"],
        "value": value,
        "label": f"{'Allumer' if value == 'on' else 'Éteindre'} la lumière {room['phrase']}",
        "example": f"{'Allume' if value == 'on' else 'Éteins'} la lumière {room['phrase']}",
        "feature": None,
    }
    for room in ROOM_LIGHTS
    for value in ("on", "off")
]
ALL_COMMAND_CATALOG = COMMAND_CATALOG + ROOM_COMMAND_CATALOG

SCENARIO_CATALOG = [
    {"id": "confort", "label": "Scénario Confort", "example": "Active le scénario Confort", "commands": [
        {"actuator": "mode", "value": "manual"},
        {"actuator": "led", "value": "on"},
        {"actuator": "fan", "value": "off"},
    ], "demo_only": False},
    {"id": "ventilation", "label": "Scénario Ventilation", "example": "Active le scénario Ventilation", "commands": [
        {"actuator": "mode", "value": "manual"},
        {"actuator": "fan", "value": "on"},
    ], "demo_only": False},
    {"id": "absence", "label": "Scénario Absence", "example": "Active le scénario Absence", "feature": None, "commands": [
        {"actuator": "led", "value": "off"},
        {"actuator": "fan", "value": "off"},
        {"actuator": "mode", "value": "auto"},
    ], "demo_only": False},
    {"id": "alerteAir", "label": "Scénario Alerte air (démo)", "example": "Active le scénario Alerte air", "commands": [
        {"actuator": "fan", "value": "on"},
        {"actuator": "buzzer", "value": "on"},
    ], "demo_only": True},
]

INFO_QUESTIONS = [
    "Quelle est la température actuelle ?",
    "La maison est-elle occupée ?",
    "La porte est-elle ouverte ?",
    "Quel est le taux d’humidité ?",
    "Quelle est la qualité de l’air ?",
    "Quelle est l’humidité du sol ?",
    "Quelles lumières sont allumées ?",
    "Quelles commandes sont disponibles ?",
]


class AssistantError(ValueError):
    """Erreur métier sans détail interne sensible."""


class CommandDenied(AssistantError):
    """La commande est valide mais interdite pour ce compte."""


class GeminiError(AssistantError):
    """Le service Gemini est indisponible ou sa réponse est invalide."""


def normalize(text: str) -> str:
    # Conserver l’apostrophe comme séparateur avant la suppression des accents ;
    # sinon « l’arrosage » deviendrait le mot inexistant « larrosage ».
    text = str(text or "").replace("’", "'").replace("`", "'")
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", text)).strip()


def _has(text: str, pattern: str) -> bool:
    return re.search(rf"\b(?:{pattern})\b", text) is not None


def _action(actuator: str, value: str) -> dict[str, str]:
    return {"actuator": actuator, "value": value}


def _canonical_actuator(actuator: str) -> str:
    return "light_salon" if actuator == "led" else actuator


# Les verbes sont normalisés (sans accents) et reconnus uniquement en début
# d'ordre ou après une formulation polie explicitement directive.
ORDER_VERBS = (
    r"ouvre|ouvrir|ouvrez|ferme|fermer|fermez|verrouille|verrouiller|verrouillez|"
    r"deverrouille|deverrouiller|deverrouillez|allume|allumer|allumez|"
    r"eteins|eteindre|eteignez|active|activer|activez|desactive|desactiver|desactivez|"
    r"lance|lancer|lancez|demarre|demarrer|demarrez|arrete|arreter|arretez|"
    r"stoppe|stopper|stoppez|mets|mettre|mettez|passe|passer|passez|"
    r"ventile|ventiler|ventilez|arrose|arroser|arrosez"
)


def _is_command_request(text: str) -> bool:
    """Exclut les descriptions et les questions « comment… » des ordres."""
    text = re.sub(r"^(?:s il te plait|svp|please)\s+", "", text)
    if re.match(rf"^(?:{ORDER_VERBS})\b", text):
        return True

    # Une question comme « Peux-tu m'expliquer comment allumer… ? » ne doit
    # pas devenir une commande. La demande polie doit donc contenir le verbe
    # d'action immédiatement après le sujet, pas une demande d'explication.
    polite_prefix = (
        r"(?:(?:peux|pourrais)\s+(?:tu\s+)?|je\s+(?:veux|voudrais)\s+|"
        r"tu\s+(?:peux|pourrais)\s+)"
    )
    if re.match(
        rf"^{polite_prefix}(?:s il te plait\s+)?(?:{ORDER_VERBS})\b",
        text,
    ):
        return True
    return bool(re.match(rf"^dis moi(?:\s+(?:d|de))?\s+(?:{ORDER_VERBS})\b", text))


def _command_clauses(text: str) -> list[str]:
    """Sépare les ordres composées sans couper les énumérations de pièces."""
    return [
        part.strip()
        for part in re.split(
            rf"\s+(?:et|puis|ensuite)\s+(?=(?:{ORDER_VERBS})\b)", text,
        )
        if part.strip()
    ]


def _validate_command_connectors(text: str) -> None:
    """Refuse les connecteurs ambigus au lieu de perdre une action.

    Les énumérations de pièces (« du salon et de la cuisine ») restent valides.
    En revanche, un « et » suivi d'un autre équipement doit être séparé avant
    son verbe ; sinon l'ordre est ambigu et ne doit provoquer aucune action.
    """
    if re.search(r"\s+(?:puis|ensuite)\s+", text):
        raise AssistantError("La formulation contient un connecteur non reconnu.")
    parts = re.split(r"\s+et\s+", text)
    if len(parts) == 1:
        return
    room_names = {normalize(alias) for room in ROOM_LIGHTS for alias in room["aliases"]}
    for part in parts[1:]:
        # Après normalisation, « de l’entrée » devient « de l entree ».
        name = re.sub(r"^(?:(?:de|du|des|la|le|les|l)\s+)+", "", part).strip()
        if name not in room_names:
            raise AssistantError("La formulation contient une commande ou une pièce non reconnue.")


def _parse_room_light(text: str, add) -> bool:
    """Reconnaît les ordres explicitement adressés à une ou plusieurs pièces."""
    if _has(text, "sauf|excepte|exception"):
        raise AssistantError("Les exceptions de pièces ne sont pas prises en charge ; précisez chaque pièce.")
    mentioned = [
        room for room in ROOM_LIGHTS
        if any(_has(text, alias) for alias in room["aliases"])
    ]
    all_house = _has(text, "toute la maison|toutes les pieces|toutes les lumieres|tous les lumieres|la maison")
    if not mentioned and not all_house:
        return False
    if all_house and mentioned:
        raise AssistantError("Précisez soit toutes les pièces, soit les pièces explicitement nommées.")
    light_context = _has(text, "lumieres?|eclairage|lampe|led")
    direct_room_order = any(
        re.search(
            rf"\b(?:{ORDER_VERBS})\s+(?:la\s+|le\s+|les\s+)?{re.escape(alias)}\b",
            text,
        ) is not None
        for room in mentioned
        for alias in room["aliases"]
    )
    if not light_context and not direct_room_order and not all_house:
        return False
    off = _has(text, "eteins|eteindre|eteignez|desactive|desactiver|desactivez|arrete|arreter|arretez|off")
    on = _has(text, "allume|allumer|allumez|active|activer|activez|marche|on")
    if not off and not on:
        return False
    rooms = ROOM_LIGHTS if all_house else mentioned
    for room in rooms:
        if off:
            add(room["actuator"], "off")
        if on:
            add(room["actuator"], "on")
    return True


def _scenario_actions(text: str, demo: bool) -> list[dict[str, Any]]:
    if not _has(text, "scenario|scenarios"):
        return []
    matches = []
    for scenario in SCENARIO_CATALOG:
        # Les identifiants camelCase sont convertis en formulation française.
        name = {"alerteAir": "alerte air"}.get(scenario["id"], normalize(scenario["id"]))
        if _has(text, name):
            matches.append(scenario)
    if len(matches) > 1:
        raise AssistantError("Précisez un seul scénario par clause.")
    if matches and not (matches[0]["demo_only"] and not demo):
        return [{"type": "scenario", "id": matches[0]["id"]}]
    return []


def _validate_action_compatibility(actions: list[dict[str, Any]]) -> None:
    """Compare les commandes effectives, y compris celles des scénarios."""
    seen: dict[str, Any] = {}
    for action in actions:
        if action.get("type") == "scenario":
            scenario = next(
                (item for item in SCENARIO_CATALOG if item["id"] == action.get("id")),
                None,
            )
            commands = scenario["commands"] if scenario else []
        else:
            commands = [action]
        for command in commands:
            actuator = command.get("actuator")
            if actuator not in VALUES:
                continue
            # `led` et `light_salon` sont deux noms pour une même zone.
            key = _canonical_actuator(actuator)
            value = command.get("value")
            if key in seen and seen[key] != value:
                raise AssistantError("La demande contient des commandes contradictoires.")
            seen[key] = value


def parse_assistant(text: str, demo: bool = False) -> list[dict[str, Any]]:
    """Retourne les intentions explicitement reconnaissables, jamais celles du LLM."""
    normalized = normalize(text)
    if not _is_command_request(normalized):
        return []
    clauses = _command_clauses(normalized)
    if len(clauses) > 1:
        actions: list[dict[str, Any]] = []
        for clause in clauses:
            _validate_command_connectors(clause)
            clause_actions = parse_assistant(clause, demo=demo)
            if not clause_actions:
                raise AssistantError("Une des commandes composées n’a pas été reconnue.")
            for item in clause_actions:
                if item.get("type") == "scenario":
                    if not any(existing.get("id") == item.get("id") for existing in actions):
                        actions.append(item)
                    continue
                previous = next(
                    (existing for existing in actions
                     if _canonical_actuator(existing.get("actuator", "")) == _canonical_actuator(item.get("actuator", ""))),
                    None,
                )
                if previous and previous["value"] != item["value"]:
                    raise AssistantError("La demande contient des commandes contradictoires.")
                if not previous:
                    actions.append(item)
        _validate_action_compatibility(actions)
        return actions
    _validate_command_connectors(normalized)
    if len(re.findall(rf"\b(?:{ORDER_VERBS})\b", normalized)) > 1:
        raise AssistantError("Plusieurs verbes d’action sans connecteur valide ; utilisez « et », « puis » ou « ensuite ».")
    scenarios = _scenario_actions(normalized, demo)
    if scenarios:
        return scenarios
    if _has(normalized, "scenario|scenarios"):
        raise AssistantError("Ce scénario est inconnu ou non disponible en mode connecté.")
    actions: list[dict[str, Any]] = []

    def add(actuator: str, value: str | None) -> None:
        if not value:
            return
        key = _canonical_actuator(actuator)
        previous = next(
            (item for item in actions if _canonical_actuator(item.get("actuator", "")) == key),
            None,
        )
        if previous and previous["value"] != value:
            raise AssistantError("La demande contient des commandes contradictoires.")
        if not previous:
            actions.append(_action(actuator, value))

    room_light_handled = _parse_room_light(normalized, add)
    other_equipment = any(_has(normalized, pattern) for pattern in (
        r"ventilation|ventilateur|air|air conditionne|clim|ventile",
        r"arrosage|pompe|irrigation|arrose|arroser|arrosez",
        r"alarme|buzzer|sonore",
        r"mode|automatisation",
        r"porte",
    ))
    if room_light_handled and other_equipment:
        raise AssistantError("Une clause ne doit contenir qu’un équipement ; utilisez « et », « puis » ou « ensuite ».")

    # La porte est traitée avant les questions d'information : seuls les verbes
    # d'ordre (ou une formulation polie avec ce verbe) déclenchent une action.
    light_context = _has(normalized, "lumieres?|eclairage|lampe|led")
    door_context = _has(normalized, "porte") or not light_context
    if _has(normalized, "porte|entree") and door_context:
        if _has(normalized, "ferme|fermer|fermez|verrouille|verrouiller|verrouillez|close"):
            add("door", "closed")
        if _has(normalized, "ouvre|ouvrir|ouvrez|deverrouille|deverrouiller|deverrouillez|open"):
            add("door", "open")

    if not room_light_handled and _has(normalized, "lumieres?|eclairage|lampe|led"):
        if _has(normalized, "eteins|eteindre|eteignez|desactive|desactiver|desactivez|arrete|arreter|arretez|off"):
            add("led", "off")
        if _has(normalized, "allume|allumer|allumez|active|activer|activez|marche|on"):
            add("led", "on")

    if _has(normalized, "ventilation|ventilateur|air|air conditionne|clim|ventile"):
        if _has(normalized, "eteins|eteindre|desactive|desactiver|arrete|arreter|arretez|stoppe|stopper|stoppez|off"):
            add("fan", "off")
        if _has(normalized, "allume|allumer|active|activer|activez|ventile|ventiler|ventilez|demarre|demarrer|demarrez|marche|on"):
            add("fan", "on")

    pump_context = _has(normalized, "arrosage|pompe|irrigation|arrose|arroser|arrosez")
    if pump_context:
        if _has(normalized, "arrete|arreter|arretez|stoppe|stopper|stoppez|desactive|desactiver|desactivez|eteins|off"):
            add("pump", "off")
        if _has(normalized, "lance|lancer|lancez|demarre|demarrer|demarrez|active|activer|activez|arrose|arroser|arrosez|on"):
            add("pump", "on")

    if _has(normalized, "alarme|buzzer|sonore"):
        if _has(normalized, "desactive|desactiver|desactivez|eteins|arrete|arreter|arretez|off"):
            add("buzzer", "off")
        if _has(normalized, "active|activer|activez|allume|allumer|demarre|demarrer|demarrez|on"):
            add("buzzer", "on")

    if _has(normalized, "mode|automatisation"):
        if _has(normalized, "automatique|auto"):
            add("mode", "auto")
        if _has(normalized, "manuel|manuelle"):
            add("mode", "manual")

    return actions


def authorize_action(action: dict[str, Any], user: dict[str, Any], features: dict[str, bool], demo: bool = False) -> None:
    """Applique les droits serveur ; lève CommandDenied sans publier MQTT."""
    if action.get("type") == "scenario":
        scenario = next((item for item in SCENARIO_CATALOG if item["id"] == action.get("id")), None)
        if not scenario or (scenario["demo_only"] and not demo):
            raise CommandDenied("Ce scénario n’est pas disponible en mode connecté.")
        for command in scenario["commands"]:
            authorize_action(command, user, features, demo)
        return
    actuator = action.get("actuator")
    value = action.get("value")
    if actuator not in VALUES or value not in VALUES[actuator]:
        raise AssistantError("Commande inconnue.")
    if actuator not in RIGHTS.get(user.get("role"), set()):
        raise CommandDenied("Votre rôle ne permet pas cette commande.")
    if actuator == "pump" and not features.get("garden", False):
        raise CommandDenied("Le module jardin est désactivé pour ce compte.")


def catalog_for_user(user: dict[str, Any], features: dict[str, bool]) -> dict[str, Any]:
    commands = []
    for item in ALL_COMMAND_CATALOG:
        try:
            authorize_action(_action(item["actuator"], item["value"]), user, features)
            allowed = True
        except (CommandDenied, AssistantError):
            allowed = False
        commands.append({**item, "allowed": allowed})
    scenarios = []
    for item in SCENARIO_CATALOG:
        try:
            authorize_action({"type": "scenario", "id": item["id"]}, user, features)
            allowed = True
        except (CommandDenied, AssistantError):
            allowed = False
        scenarios.append({**item, "allowed": allowed})
    return {
        "commands": commands,
        "scenarios": scenarios,
        "info_questions": INFO_QUESTIONS,
        "gemini_configured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
        "model": os.getenv("GEMINI_MODEL", "gemini-2.0-flash"),
    }


def _number(value: Any) -> str | None:
    if value is None or value == "":
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return str(value)
    if not number == number or number in (float("inf"), float("-inf")):
        return None
    return str(int(number)) if number.is_integer() else f"{number:.1f}"


def _boolean(value: Any) -> bool | None:
    if value is None or value == "":
        return None
    if isinstance(value, str):
        normalized = value.strip().lower()
        if normalized in {"true", "yes", "oui", "open", "opened"}:
            return True
        if normalized in {"false", "no", "non", "closed", "close"}:
            return False
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(number):
        return None
    return number != 0


def _reading(measurements: dict[str, Any], name: str, unit: str = "") -> str:
    item = measurements.get(name)
    if not item or item.get("value") in (None, ""):
        return "indisponible"
    raw = item.get("value")
    if item.get("unit") == "bool" or name in {"presence", "door_open"}:
        boolean = _boolean(raw)
        if boolean is None:
            return "indisponible"
        return "oui" if boolean else "non"
    value = _number(raw)
    if value is None:
        return "indisponible"
    return f"{value} {item.get('unit') or unit}".strip()


def _room_light_on(actuators: dict[str, Any], room: dict[str, str], legacy_on: bool = False) -> bool:
    value = actuators.get(room["actuator"])
    if value is not None and value != "":
        return value in (True, "on", 1, "1")
    if room["id"] == "salon":
        legacy_value = actuators.get("led")
        if legacy_value is not None and legacy_value != "":
            return legacy_value in (True, "on", 1, "1")
        return bool(legacy_on)
    # Un ancien appareil ne publie pas l'état des autres zones : ne pas
    # transformer son état global en fausses mesures pour toute la villa.
    return False


def _room_light_summary(actuators: dict[str, Any], selected: dict[str, str] | None = None) -> str:
    has_state = "led" in actuators or any(room["actuator"] in actuators for room in ROOM_LIGHTS)
    if not has_state:
        return "état des lumières indisponible"
    legacy_on = actuators.get("led") in (True, "on", 1, "1")
    rooms = [selected] if selected else ROOM_LIGHTS
    return " · ".join(
        f"{room['label']} : {'allumée' if _room_light_on(actuators, room, legacy_on) else 'éteinte'}"
        for room in rooms
    )


def house_summary(snapshot: dict[str, Any]) -> str:
    device = snapshot.get("device") or {}
    state = device.get("state") or {}
    actuators = state.get("actuators") or {}
    measurements = snapshot.get("measurements") or {}
    online = "en ligne" if device.get("online") else "hors ligne"
    parts = [f"ESP32 {online}", f"mode {state.get('mode') or 'indisponible'}"]
    for name, label, unit in (
        ("temperature", "température", "°C"), ("humidity", "humidité", "%"),
        ("light", "luminosité", "lux"), ("presence", "présence", ""),
        ("gas", "indice de gaz", "/100"), ("distance", "distance", "cm"),
        ("door_open", "porte", ""), ("soil_moisture", "humidité du sol", "%"),
        ("pm25", "PM2.5", "µg/m³"),
    ):
        value = _reading(measurements, name, unit)
        if value != "indisponible":
            parts.append(f"{label} : {value}")
    parts.append(f"porte commandée : {actuators.get('door', 'indisponible')}")
    parts.append(f"arrosage : {actuators.get('pump', 'indisponible')}")
    if "led" in actuators or any(room["actuator"] in actuators for room in ROOM_LIGHTS):
        parts.append(f"lumières : {_room_light_summary(actuators)}")
    return " ; ".join(parts) + "."


def local_house_answer(message: str, snapshot: dict[str, Any]) -> str:
    text = normalize(message)
    measurements = snapshot.get("measurements") or {}
    state = (snapshot.get("device") or {}).get("state") or {}
    actuators = state.get("actuators") or {}

    def answer(name: str, label: str, unit: str = "") -> str | None:
        value = _reading(measurements, name, unit)
        return f"{label} actuelle : {value}." if value != "indisponible" else f"{label} : mesure indisponible ou non autorisée."

    if _has(text, "temperature|temp") and not _has(text, "humidite"):
        return answer("temperature", "Température")
    if _has(text, "humidite") and _has(text, "sol|jardin"):
        return answer("soil_moisture", "Humidité du sol", "%")
    if _has(text, "humidite"):
        return answer("humidity", "Humidité")
    selected_light_room = next(
        (room for room in ROOM_LIGHTS if any(_has(text, alias) for alias in room["aliases"])),
        None,
    )
    if _has(text, "lumiere|lumieres|eclairage|eclairee|eclaire|allumee|allumees|eteinte|eteintes") and (
        selected_light_room or _has(text, "pieces|maison|etat|lumieres|eclairee|allumee")
    ):
        return f"Éclairage : {_room_light_summary(actuators, selected_light_room)}."
    if _has(text, "luminosite|lumiere|lux"):
        return answer("light", "Luminosité", "lux")
    if _has(text, "presence|occupee|occupe|occupation"):
        value = _reading(measurements, "presence")
        return f"Présence détectée : {value}." if value != "indisponible" else "Présence : mesure indisponible."
    if _has(text, "porte|entree"):
        value = _reading(measurements, "door_open")
        command = actuators.get("door", "indisponible")
        return f"Contact de la porte : {value} ; commande actuelle : {command}."
    if _has(text, "pm2 5|pm25|particules|gaz|qualite de l air|air"):
        if _has(text, "pm2 5|pm25|particules"):
            return answer("pm25", "Particules fines PM2.5", "µg/m³")
        return answer("gas", "Indice de gaz", "/100")
    if _has(text, "distance"):
        return answer("distance", "Distance", "cm")
    if _has(text, "mode|automatique|manuel"):
        return f"Mode de la maison : {state.get('mode') or 'indisponible'}."
    if _has(text, "arrosage|pompe|jardin"):
        return f"Arrosage : {actuators.get('pump', 'indisponible')}. {house_summary(snapshot)}"
    if _has(text, "energie|solaire|solar"):
        return "Aucune mesure de production solaire n’est fournie dans cet instantané ; je ne l’invente pas."
    return house_summary(snapshot)


def _command_reply(actions: list[dict[str, Any]]) -> str:
    labels = []
    for action in actions:
        if action.get("type") == "scenario":
            scenario = next((item for item in SCENARIO_CATALOG if item["id"] == action["id"]), None)
            labels.append(scenario["label"] if scenario else action["id"])
        else:
            item = next((item for item in ALL_COMMAND_CATALOG if item["actuator"] == action["actuator"] and item["value"] == action["value"]), None)
            labels.append(item["label"] if item else f"{action['actuator']} {action['value']}")
    return "Commande reconnue : " + ", ".join(labels) + ". Je la transmets au circuit de la maison."


def _gemini_reply(message: str, snapshot: dict[str, Any], api_key: str, model: str) -> str:
    # La clé passe dans un en-tête, jamais dans l'URL ni dans le contexte.
    context = {
        "device": snapshot.get("device") or {},
        "measurements": snapshot.get("measurements") or {},
    }
    prompt = (
        "Contexte instantané de la maison Smart Home, en français et avec unités :\n"
        + json.dumps(context, ensure_ascii=False, default=str)
        + "\n\nQuestion de l’utilisateur : " + message
    )
    system = (
        "Tu es l’assistant d’une villa connectée. Réponds en français, brièvement et avec les unités. "
        "Utilise uniquement le contexte instantané fourni ; si une valeur est absente, dis qu’elle est indisponible. "
        "Ne déclenche et n’invente aucune commande. Ne donne pas de conseil de sécurité ou de diagnostic au-delà des mesures."
    )
    payload = {
        "system_instruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 400},
    }
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    request = urllib.request.Request(
        url,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            result = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        log.warning("Gemini a répondu HTTP %s", error.code)
        raise GeminiError("Gemini a refusé la requête. Vérifiez la configuration du serveur.") from error
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
        log.warning("Gemini indisponible (%s)", type(error).__name__)
        raise GeminiError("Gemini est temporairement indisponible.") from error
    try:
        parts = result["candidates"][0]["content"]["parts"]
        reply = "".join(part.get("text", "") for part in parts).strip()
    except (KeyError, IndexError, TypeError) as error:
        raise GeminiError("Réponse Gemini invalide.") from error
    if not reply:
        raise GeminiError("Réponse Gemini vide.")
    return reply


def answer_message(
    message: str,
    snapshot: dict[str, Any],
    user: dict[str, Any],
    features: dict[str, bool],
    *,
    demo: bool = False,
    api_key: str | None = None,
    model: str | None = None,
) -> dict[str, Any]:
    """Répond sans jamais faire confiance au LLM pour une action MQTT."""
    actions = parse_assistant(message, demo=demo)
    for action in actions:
        authorize_action(action, user, features, demo=demo)
    configured_key = (api_key if api_key is not None else os.getenv("GEMINI_API_KEY", "")).strip()
    selected_model = model or os.getenv("GEMINI_MODEL", "gemini-2.0-flash")
    base = {
        "actions": actions,
        "action": actions[0] if actions else None,
        "gemini_configured": bool(configured_key),
    }
    if actions:
        return {**base, "reply": _command_reply(actions), "provider": "local"}

    text = normalize(message)
    if _has(text, "commandes|commandes disponibles|liste|aide"):
        return {
            **base,
            "reply": "Voici le catalogue complet des commandes et des questions d’état.",
            "commands": catalog_for_user(user, features),
            "provider": "local",
        }

    if _is_command_request(text):
        return {
            **base,
            "reply": "Je n’ai pas reconnu cette commande. Consultez le catalogue des formulations acceptées.",
            "commands": catalog_for_user(user, features),
            "provider": "local",
        }

    if configured_key:
        try:
            reply = _gemini_reply(message, snapshot, configured_key, selected_model)
            return {**base, "reply": reply, "provider": "gemini"}
        except GeminiError as error:
            # Le fallback reste grounded dans les mesures et indique clairement
            # que la réponse n'est pas celle de Gemini.
            log.info("Fallback local pour Gemini: %s", error)
            return {
                **base,
                "reply": "Réponse locale (Gemini indisponible) : " + local_house_answer(message, snapshot),
                "provider": "local",
                "fallback": True,
            }
    return {
        **base,
        "reply": local_house_answer(message, snapshot),
        "provider": "local",
        "fallback": not bool(configured_key),
    }
