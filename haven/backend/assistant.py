"""Small, deterministic Haven assistant.

This is deliberately not a cloud AI service: it answers questions about the
current Haven catalog and in-memory state, and can queue real device commands.
No legacy assistant module or legacy assistant endpoint is imported.
"""
from __future__ import annotations

import re
from typing import Any


GREETING = (
    "Bonjour ! Je suis l’assistant Haven. Je peux vous donner l’état des "
    "appareils et capteurs, ou exécuter une commande comme « éteins le pool »."
)


def _normalize(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip().lower())


def answer_haven_message(
    message: str,
    state: dict[str, Any],
    devices: dict[str, dict[str, Any]],
    measurements: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    """Return a French response and, optionally, one Haven device command."""
    text = _normalize(message)
    if not text:
        return {"message": "Décrivez ce que vous souhaitez faire pour Haven.", "command": None}

    if re.search(r"\b(bonjour|salut|hello|bonsoir)\b", text):
        return {"message": GREETING, "command": None}

    if "température" in text or "temperature" in text:
        reading = measurements.get("temperature", {})
        return {
            "message": f"La température Haven est de {reading.get('value', '—')} {reading.get('unit', '°C')}.",
            "command": None,
        }
    if "humidité" in text or "humidite" in text:
        reading = measurements.get("humidity", {})
        return {
            "message": f"L’humidité est de {reading.get('value', '—')} {reading.get('unit', '%')}.",
            "command": None,
        }
    if "qualité de l’air" in text or "qualite de l air" in text or "poussières" in text or "pm25" in text or "pm2.5" in text:
        reading = measurements.get("pm25", {})
        return {
            "message": f"Les particules fines PM2,5 sont à {reading.get('value', '—')} {reading.get('unit', 'µg/m³')}.",
            "command": None,
        }

    aliases = {
        "piscine": "pool", "pool": "pool", "climatiseur": "climate", "clim": "climate",
        "ventilation": "ventilation", "cuisine": "kitchen", "enceinte": "speaker",
        "salle à manger": "dining", "salle a manger": "dining", "chambre": "bedroom",
        "volets": "shades", "jardin": "garden", "irrigation": "irrigation",
        "porte": "gate", "caméra": "camera", "camera": "camera", "lumière": "living",
        "lumiere": "living", "salon": "living",
    }
    device_id = next((alias for alias in aliases if alias in text), None)
    device_id = aliases.get(device_id) if device_id else None
    wants_on = bool(re.search(r"\b(allume|allumer|marche|active|activez|ouvre|ouvres)\b", text))
    wants_off = bool(re.search(r"\b(eteins|éteins|éteindre|eteindre|off|desactive|désactive|ferme|fermer|verrouille)\b", text))

    if device_id:
        device = devices[device_id]
        if wants_on or wants_off:
            if device["values"] == ["locked", "unlocked"]:
                value = "unlocked" if wants_on else "locked"
            elif device["values"] == ["open", "closed"]:
                value = "open" if wants_on else "closed"
            elif "on" in device["values"]:
                value = "on" if wants_on else "off"
            else:
                value = device["values"][0 if wants_on else -1]
            current = state["devices"][device_id]["value"]
            action = "allumé" if value in {"on", "open", "unlocked"} else "éteint"
            return {
                "message": f"Je vais passer {device['name']} en mode « {value} » (actuellement {current}).",
                "command": {"device_id": device_id, "value": value, "action": action},
            }
        current = state["devices"][device_id]["value"]
        return {
            "message": f"{device['name']} est actuellement en mode {current}.",
            "command": None,
        }

    if re.search(r"\b(appareils|devices|état|etat|status)\b", text):
        active = [item["name"] for item in devices.values() if state["devices"][item["id"]]["value"] in {"on", "open"}]
        return {
            "message": f"Haven compte {len(devices)} appareils. En marche ou ouverts : {', '.join(active) if active else 'aucun'}.",
            "command": None,
        }

    return {
        "message": "Je peux consulter les capteurs, l’état des 13 appareils ou exécuter une commande Haven, par exemple « active la ventilation ».",
        "command": None,
    }
