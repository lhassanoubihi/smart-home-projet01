"""Standalone Haven smart-home API.

The historical Smart Home API in /backend is intentionally not imported or changed.
Haven uses an in-memory demo store by default and can optionally bridge commands to
its own MQTT namespace. See /haven/README.md for configuration and launch steps.
"""
from __future__ import annotations

import copy
import hashlib
import hmac
import json
import os
import secrets
import threading
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field

from haven.backend.assistant import answer_haven_message

try:  # MQTT is optional so the local demo only needs FastAPI.
    import paho.mqtt.client as mqtt
except ImportError:  # pragma: no cover - depends on the local Python environment
    mqtt = None  # type: ignore[assignment]

HAVEN_ROOT = Path(__file__).resolve().parents[1]
CATALOG = json.loads((HAVEN_ROOT / "config" / "catalog.json").read_text(encoding="utf-8"))
DEVICES = {item["id"]: item for item in CATALOG["devices"]}
SENSORS = {item["id"]: item for item in CATALOG["sensors"]}
ACTUATOR_DEVICES = {item["actuator"]: item["id"] for item in CATALOG["devices"]}
GROUP = os.getenv("HAVEN_GROUP_ID", CATALOG["group"])
BASE_TOPIC = f"haven/{GROUP}"
COMMANDS_TOPIC = f"{BASE_TOPIC}/commands"
TELEMETRY_TOPIC = f"{BASE_TOPIC}/telemetry"
STATUS_TOPIC = f"{BASE_TOPIC}/status"
ACK_TOPIC = f"{BASE_TOPIC}/ack"

# Haven has its own administrator account. The default password is only for
# the local demo; set HAVEN_ADMIN_PASSWORD before exposing the API publicly.
ADMIN_USERNAME = os.getenv("HAVEN_ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.getenv("HAVEN_ADMIN_PASSWORD", "haven1234")
ADMIN_ID = "haven-admin"
ADMIN_FEATURES = {"garden": True, "air_quality": True, "voice_assistant": True}
SESSION_TTL_SECONDS = max(60, int(os.getenv("HAVEN_SESSION_TTL_SECONDS", "28800")))
# The salt is process-local, like the in-memory session store. A real deployment
# should persist a password hash and use a persistent session store.
ADMIN_PASSWORD_SALT = secrets.token_bytes(16)
ADMIN_PASSWORD_HASH = hashlib.pbkdf2_hmac(
    "sha256", ADMIN_PASSWORD.encode("utf-8"), ADMIN_PASSWORD_SALT, 120_000,
)
SESSIONS: dict[str, dict[str, Any]] = {}
BEARER = HTTPBearer(auto_error=False)

INITIAL_VALUES = {
    "living": "on", "climate": "on", "ventilation": "off", "kitchen": "on",
    "speaker": "on", "dining": "on", "bedroom": "on", "shades": "open",
    "garden": "on", "pool": "on", "irrigation": "off", "gate": "locked",
    "camera": "off",
}
INITIAL_MEASUREMENTS = {
    "temperature": {"value": 23.4, "unit": "°C"},
    "humidity": {"value": 47, "unit": "%"},
    "light": {"value": 479, "unit": "lux"},
    "presence": {"value": 1, "unit": "bool"},
    "gas": {"value": 16, "unit": "index"},
    "distance": {"value": 82, "unit": "cm"},
    "door_open": {"value": 0, "unit": "bool"},
    "soil_moisture": {"value": 42, "unit": "%"},
    "pm25": {"value": 8, "unit": "µg/m³"},
}

STATE_LOCK = threading.RLock()
STATE: dict[str, Any] = {
    "controller": {
        "id": CATALOG["controller"]["id"],
        "name": CATALOG["controller"]["name"],
        "online": False,
        "last_seen": None,
    },
    "devices": {
        device_id: {
            "id": device_id,
            "name": item["name"],
            "actuator": item["actuator"],
            "pin": item["pin"],
            "value": INITIAL_VALUES[device_id],
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        for device_id, item in DEVICES.items()
    },
    "measurements": copy.deepcopy(INITIAL_MEASUREMENTS),
    "commands": {},
}

MQTT_CLIENT: Any = None
MQTT_CONNECTED = False
MQTT_ENABLED = False


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def public_state() -> dict[str, Any]:
    with STATE_LOCK:
        result = copy.deepcopy(STATE)
    result["controller"]["group"] = GROUP
    result["controller"]["mqtt_topic"] = BASE_TOPIC
    result["controller"]["simulation"] = not MQTT_ENABLED or not MQTT_CONNECTED
    return result


def publish(topic: str, payload: dict[str, Any], retain: bool = False) -> bool:
    if MQTT_CLIENT is None or not MQTT_CONNECTED:
        return False
    MQTT_CLIENT.publish(topic, json.dumps(payload), qos=1, retain=retain)
    return True


def ingest_telemetry(payload: dict[str, Any]) -> None:
    """Accept the same measurement names used by the Haven frontend catalog."""
    with STATE_LOCK:
        values = payload.get("values", {})
        if not isinstance(values, dict):
            raise ValueError("values must be an object")
        for key, value in values.items():
            if key not in INITIAL_MEASUREMENTS:
                continue
            if isinstance(value, dict):
                value = value.get("value")
            if isinstance(value, bool) or isinstance(value, (int, float)) or isinstance(value, str):
                STATE["measurements"][key] = {
                    "value": value,
                    "unit": INITIAL_MEASUREMENTS[key]["unit"],
                    "timestamp": utc_now(),
                }
        actuators = payload.get("actuators", {})
        if isinstance(actuators, dict):
            for actuator, value in actuators.items():
                device_id = ACTUATOR_DEVICES.get(actuator)
                if device_id and str(value) in DEVICES[device_id]["values"]:
                    STATE["devices"][device_id]["value"] = str(value)
                    STATE["devices"][device_id]["updated_at"] = utc_now()
        STATE["controller"]["online"] = payload.get("online", True) is True
        STATE["controller"]["last_seen"] = utc_now()


def ingest_status(payload: dict[str, Any]) -> None:
    with STATE_LOCK:
        STATE["controller"]["online"] = payload.get("online") is True
        STATE["controller"]["last_seen"] = utc_now()


def ingest_ack(payload: dict[str, Any]) -> None:
    command_id = str(payload.get("id", ""))
    with STATE_LOCK:
        if command_id in STATE["commands"]:
            STATE["commands"][command_id]["status"] = "done" if payload.get("status") == "done" else "rejected"
            STATE["commands"][command_id]["reason"] = str(payload.get("reason", ""))[:200]
            STATE["commands"][command_id]["acked_at"] = utc_now()


def on_mqtt_connect(client: Any, *_args: Any) -> None:
    global MQTT_CONNECTED
    MQTT_CONNECTED = True
    for topic in (TELEMETRY_TOPIC, STATUS_TOPIC, ACK_TOPIC):
        client.subscribe(topic, qos=1)


def on_mqtt_message(_client: Any, _userdata: Any, message: Any) -> None:
    global MQTT_CONNECTED
    try:
        payload = json.loads(message.payload)
        leaf = message.topic.rsplit("/", 1)[-1]
        if leaf == "telemetry":
            ingest_telemetry(payload)
        elif leaf == "status":
            ingest_status(payload)
        elif leaf == "ack":
            ingest_ack(payload)
    except (ValueError, TypeError, json.JSONDecodeError):
        # A malformed device message must not stop the API or the MQTT loop.
        return


def start_mqtt() -> None:
    global MQTT_CLIENT, MQTT_CONNECTED, MQTT_ENABLED
    MQTT_ENABLED = os.getenv("HAVEN_MQTT_ENABLED", "false").lower() in {"1", "true", "yes", "on"}
    if not MQTT_ENABLED:
        return
    if mqtt is None:
        raise RuntimeError("paho-mqtt is required when HAVEN_MQTT_ENABLED=true")
    MQTT_CLIENT = mqtt.Client(
        mqtt.CallbackAPIVersion.VERSION2,
        client_id=f"haven-backend-{GROUP}-{uuid.uuid4().hex[:6]}",
    )
    username = os.getenv("HAVEN_MQTT_USERNAME", "haven-backend")
    password = os.getenv("HAVEN_MQTT_PASSWORD", "")
    if username:
        MQTT_CLIENT.username_pw_set(username, password)
    if os.getenv("HAVEN_MQTT_TLS", "false").lower() in {"1", "true", "yes", "on"}:
        MQTT_CLIENT.tls_set(ca_certs=os.getenv("HAVEN_MQTT_CA") or None)
    MQTT_CLIENT.on_connect = on_mqtt_connect
    MQTT_CLIENT.on_message = on_mqtt_message
    MQTT_CLIENT.connect_async(
        os.getenv("HAVEN_MQTT_HOST", "127.0.0.1"),
        int(os.getenv("HAVEN_MQTT_PORT", "1883")),
        keepalive=60,
    )
    MQTT_CLIENT.loop_start()


def stop_mqtt() -> None:
    global MQTT_CONNECTED
    if MQTT_CLIENT is not None:
        MQTT_CLIENT.loop_stop()
        MQTT_CLIENT.disconnect()
    MQTT_CONNECTED = False


@asynccontextmanager
async def lifespan(_app: FastAPI):
    start_mqtt()
    try:
        yield
    finally:
        stop_mqtt()


app = FastAPI(title="Haven Smart Home API", version="1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in os.getenv("HAVEN_WEB_ORIGINS", "").split(",") if origin.strip()],
    allow_origin_regex=r"^https?://(?:localhost|127\.0\.0\.1)(?::\d+)?$",
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization"],
)


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=200)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)


class DeviceCommand(BaseModel):
    value: str = Field(min_length=1, max_length=40)


class Telemetry(BaseModel):
    values: dict[str, Any] = Field(default_factory=dict)
    actuators: dict[str, Any] = Field(default_factory=dict)
    online: bool = True


def unauthorized() -> HTTPException:
    return HTTPException(
        status_code=401,
        detail="Identifiants Haven invalides ou session expirée",
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_admin(
    credentials: HTTPAuthorizationCredentials | None = Depends(BEARER),
) -> dict[str, Any]:
    """Validate a Haven-only Bearer token; never consult legacy sessions."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise unauthorized()
    session = SESSIONS.get(credentials.credentials)
    if session is None or session["expires_at"] <= time.time():
        SESSIONS.pop(credentials.credentials, None)
        raise unauthorized()
    return {"id": session["user_id"], "username": session["username"], "role": "admin"}


@app.post("/api/auth/login")
def haven_login(body: LoginRequest) -> dict[str, Any]:
    candidate = hashlib.pbkdf2_hmac(
        "sha256", body.password.encode("utf-8"), ADMIN_PASSWORD_SALT, 120_000,
    )
    username_valid = hmac.compare_digest(body.username, ADMIN_USERNAME)
    password_valid = hmac.compare_digest(candidate, ADMIN_PASSWORD_HASH)
    if not username_valid or not password_valid:
        raise unauthorized()
    now = time.time()
    for token, session in list(SESSIONS.items()):
        if session["expires_at"] <= now:
            SESSIONS.pop(token, None)
    token = secrets.token_urlsafe(32)
    expires_at = now + SESSION_TTL_SECONDS
    SESSIONS[token] = {
        "user_id": ADMIN_ID,
        "username": ADMIN_USERNAME,
        "expires_at": expires_at,
    }
    return {
        "house": "haven",
        "token": token,
        "token_type": "bearer",
        "expires_at": datetime.fromtimestamp(expires_at, timezone.utc).isoformat(),
        "id": ADMIN_ID,
        "username": ADMIN_USERNAME,
        "role": "admin",
        "features": ADMIN_FEATURES,
    }


@app.get("/api/auth/me")
def haven_me(admin: dict[str, Any] = Depends(get_current_admin)) -> dict[str, Any]:
    return {**admin, "house": "haven", "features": ADMIN_FEATURES}


@app.post("/api/auth/logout")
def haven_logout(
    credentials: HTTPAuthorizationCredentials | None = Depends(BEARER),
    _admin: dict[str, Any] = Depends(get_current_admin),
) -> dict[str, bool]:
    if credentials is not None:
        SESSIONS.pop(credentials.credentials, None)
    return {"ok": True}


@app.get("/")
def index() -> dict[str, str]:
    return {"house": "haven", "api": "/api/haven/state", "docs": "/docs"}


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "ok": True,
        "house": "haven",
        "group": GROUP,
        "mqtt": MQTT_CONNECTED,
        "mqtt_enabled": MQTT_ENABLED,
        "simulation": not MQTT_CONNECTED,
        "devices": len(DEVICES),
        "sensors": len(SENSORS),
    }


@app.get("/api/haven/state")
def haven_state(_admin: dict[str, Any] = Depends(get_current_admin)) -> dict[str, Any]:
    return public_state()


@app.get("/api/haven/devices")
def haven_devices(_admin: dict[str, Any] = Depends(get_current_admin)) -> dict[str, Any]:
    state = public_state()
    return {
        "group": GROUP,
        "count": len(DEVICES),
        "devices": [
            {**item, "value": state["devices"][device_id]["value"]}
            for device_id, item in DEVICES.items()
        ],
    }


@app.get("/api/haven/sensors")
def haven_sensors(_admin: dict[str, Any] = Depends(get_current_admin)) -> dict[str, Any]:
    state = public_state()
    return {
        "group": GROUP,
        "count": len(SENSORS),
        "sensors": list(SENSORS.values()),
        "measurements": state["measurements"],
    }


@app.post("/api/haven/devices/{device_id}/command", status_code=202)
def command_device(
    device_id: str,
    body: DeviceCommand,
    _admin: dict[str, Any] = Depends(get_current_admin),
) -> dict[str, Any]:
    item = DEVICES.get(device_id)
    if item is None:
        raise HTTPException(404, "Haven device unknown")
    if body.value not in item["values"]:
        raise HTTPException(422, f"Invalid value for {device_id}; expected one of {item['values']}")
    command_id = uuid.uuid4().hex
    payload = {
        "id": command_id,
        "device_id": device_id,
        "actuator": item["actuator"],
        "value": body.value,
        "ts": int(time.time()),
    }
    with STATE_LOCK:
        STATE["devices"][device_id]["value"] = body.value
        STATE["devices"][device_id]["updated_at"] = utc_now()
        STATE["commands"][command_id] = {
            **payload,
            "status": "sent" if MQTT_CONNECTED else "done",
            "transport": "mqtt" if MQTT_CONNECTED else "local-demo",
            "created_at": utc_now(),
        }
    delivered = publish(COMMANDS_TOPIC, payload)
    return {
        **payload,
        "status": "sent" if delivered else "done",
        "transport": "mqtt" if delivered else "local-demo",
    }


@app.get("/api/haven/commands/{command_id}")
def command_status(command_id: str, _admin: dict[str, Any] = Depends(get_current_admin)) -> dict[str, Any]:
    with STATE_LOCK:
        command = STATE["commands"].get(command_id)
        if command is None:
            raise HTTPException(404, "Haven command unknown")
        return copy.deepcopy(command)


@app.post("/api/haven/assistant/chat")
def haven_assistant_chat(
    body: ChatRequest,
    admin: dict[str, Any] = Depends(get_current_admin),
) -> dict[str, Any]:
    """Answer from Haven state and execute at most one validated command."""
    response = answer_haven_message(
        body.message,
        public_state(),
        copy.deepcopy(DEVICES),
        copy.deepcopy(STATE["measurements"]),
    )
    command = response.get("command")
    command_result = None
    if command:
        command_result = command_device(
            command["device_id"],
            DeviceCommand(value=command["value"]),
            admin,
        )
    return {
        "house": "haven",
        "message": response["message"],
        "command": command,
        "command_result": command_result,
    }


@app.post("/api/haven/telemetry", status_code=202)
def telemetry(body: Telemetry) -> dict[str, Any]:
    try:
        ingest_telemetry(body.model_dump())
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    publish(STATUS_TOPIC, {"device_id": CATALOG["controller"]["id"], "online": True}, retain=True)
    return {"ok": True, "group": GROUP, "received": True}


@app.post("/api/haven/status", status_code=202)
def controller_status(body: dict[str, Any]) -> dict[str, Any]:
    ingest_status(body)
    return {"ok": True, "controller": public_state()["controller"]}


if __name__ == "__main__":  # pragma: no cover - convenient direct launch
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("HAVEN_API_PORT", "8001")))
