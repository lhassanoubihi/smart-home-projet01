"""API HTTPS + ingestion MQTT/TLS + inference. Lancement : voir scripts/run_local.sh"""
import base64, hashlib, hmac, json, logging, os, secrets, threading, time, uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import jwt
import pandas as pd
import paho.mqtt.client as mqtt
import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from typing import Literal

from ml.predict import load_model, load_model_registry, predict
from backend.assistant import (
    AssistantError,
    CommandDenied,
    answer_message,
    catalog_for_user,
)
from backend.assistant import RIGHTS as ASSISTANT_RIGHTS, VALUES as ASSISTANT_VALUES

log = logging.getLogger("smarthome")
ROOT = Path(__file__).resolve().parent.parent
DB = os.environ["DATABASE_URL"]
SECRET = os.environ["JWT_SECRET"]
GROUP = os.getenv("GROUP_ID", "groupe01")
DEVICE = f"esp32-{GROUP}"
TZ = ZoneInfo(os.getenv("HOME_TZ", "Africa/Casablanca"))
UNITS = {"temperature": "°C", "humidity": "%", "light": "lux", "presence": "bool",
         "distance": "cm", "gas": "indice 0-100", "door_open": "bool",
         "soil_moisture": "%", "pm25": "µg/m³"}
OPTIONAL_SENSORS = {"soil_moisture", "pm25"}
MODULE_DEFINITIONS = {
    "garden": {"label": "Jardin automatisé", "description": "Humidité du sol et arrosage commandé."},
    "air_quality": {"label": "Qualité de l’air", "description": "Gaz, particules et alerte air."},
    "voice_assistant": {"label": "Assistant vocal", "description": "Commandes locales du navigateur."},
}
DEFAULT_FEATURES = {"garden": True, "air_quality": True, "voice_assistant": False}
CARD_LOCATIONS = {"Entrée", "Salon", "Cuisine", "Salle de bain", "Chambre", "Bureau", "Jardin"}
# Le catalogue et les droits sont partagés avec l'assistant ; le contrôle
# reste côté serveur pour les deux points d'entrée.
RIGHTS = ASSISTANT_RIGHTS
VALUES = ASSISTANT_VALUES
FAKE_CARDS = [("01:02:03:04", "resident", True, "Entrée"), ("11:22:33:44", "invite", True, "Salon"), ("55:66:77:88", "invite", False, "Jardin")]


def db():
    return psycopg.connect(DB, row_factory=dict_row)

def hash_pw(pw, salt=None):
    salt = salt or secrets.token_bytes(16)
    h = hashlib.scrypt(pw.encode(), salt=salt, n=2**14, r=8, p=1)
    return base64.b64encode(salt).decode() + "$" + base64.b64encode(h).decode()

def check_pw(pw, stored):
    salt = base64.b64decode(stored.split("$")[0])
    return hmac.compare_digest(hash_pw(pw, salt), stored)

def init_db():
    with db() as c:
        c.execute((ROOT / "db/schema.sql").read_text())
        c.execute("INSERT INTO devices(id,name) VALUES(%s,'Maison - salon') ON CONFLICT DO NOTHING", (DEVICE,))
        for name, role in (("admin", "admin"), ("resident", "resident"), ("invite", "invite")):
            pw = os.getenv(f"{name.upper()}_PASSWORD")
            if pw:
                c.execute("INSERT INTO users(username,role,password_hash) VALUES(%s,%s,%s) ON CONFLICT DO NOTHING",
                          (name, role, hash_pw(pw)))
        for uid, owner, active, location in FAKE_CARDS:
            c.execute("INSERT INTO cards(uid,user_id,active,location) SELECT %s,id,%s,%s FROM users WHERE username=%s "
                      "ON CONFLICT DO NOTHING", (uid, active, location, owner))

# ---------------- MQTT ----------------
client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"backend-{GROUP}-{secrets.token_hex(3)}")

def publish(leaf, payload, retain=False):
    return client.publish(f"iot/{GROUP}/{leaf}", json.dumps(payload), qos=1, retain=retain)

def sync_cards():
    with db() as c:
        rows = c.execute("SELECT c.uid,u.role,c.active,c.location FROM cards c JOIN users u ON u.id=c.user_id WHERE u.active=TRUE ORDER BY c.id LIMIT 10").fetchall()
    publish("cards", {"cards": rows}, retain=True)

def parse_ts(v):
    now = datetime.now(timezone.utc)
    try:
        t = datetime.fromtimestamp(float(v), timezone.utc)
    except (TypeError, ValueError, OverflowError, OSError):
        return now
    return t if abs((now - t).total_seconds()) < 60 else now

def add_event(c, etype, detail="", msg_id=None, ts=None):
    c.execute('INSERT INTO events(device_id,type,detail,msg_id,"timestamp") VALUES(%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING',
              (DEVICE, etype, detail[:200], msg_id, ts or datetime.now(timezone.utc)))

def ingest(leaf, d):
    with db() as c:
        if leaf == "status":
            online = bool(d.get("online"))
            old = c.execute("SELECT online FROM devices WHERE id=%s", (DEVICE,)).fetchone()["online"]
            c.execute("UPDATE devices SET online=%s, last_seen=CASE WHEN %s THEN now() ELSE last_seen END WHERE id=%s",
                      (online, online, DEVICE))
            if old != online:
                add_event(c, "online" if online else "offline", "appareil connecte" if online else "connexion perdue")
            return
        ts = parse_ts(d.get("ts"))
        if leaf == "telemetry":
            msg_id = str(d["msg_id"])[:64]
            values = d.get("values", {})
            for sensor, unit in UNITS.items():
                if sensor in OPTIONAL_SENSORS and sensor not in values:
                    continue
                v = values.get(sensor)
                v = float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None
                c.execute('INSERT INTO measurements(device_id,sensor,value,unit,"timestamp",msg_id) VALUES(%s,%s,%s,%s,%s,%s) '
                          "ON CONFLICT DO NOTHING", (DEVICE, sensor, v, unit, ts, msg_id))
            state = {"actuators": d.get("actuators", {}), "mode": d.get("mode", "auto")}
            c.execute("UPDATE devices SET last_seen=now(), online=TRUE, state=%s WHERE id=%s", (Jsonb(state), DEVICE))
        elif leaf == "alerts":
            add_event(c, f"alerte:{d.get('type','?')}", str(d.get("detail", "")), str(d["msg_id"]), ts)
        elif leaf == "rfid":
            # decision d'acces revue cote serveur
            card = c.execute("SELECT c.active,u.role,u.active AS user_active FROM cards c JOIN users u ON u.id=c.user_id WHERE uid=%s", (d.get("uid"),)).fetchone()
            ok = bool(d.get("granted")) and bool(card and card["active"] and card["user_active"])
            detail = f"uid={d.get('uid')} role={card['role'] if card else 'inconnu'}"
            add_event(c, "rfid:acces" if ok else "rfid:refus", detail, str(d["msg_id"]), ts)
            if d.get("granted") and not (card and card["active"] and card["user_active"]):
                add_event(c, "alerte:rfid_incoherent", detail + " (acces local avec carte ou compte non active)")
        elif leaf == "ack":
            c.execute("UPDATE commands SET status=%s, reason=%s, acked_at=now() WHERE id=%s AND status IN ('sent','expired')",
                      ("done" if d.get("status") == "done" else "rejected", str(d.get("reason", ""))[:200], d.get("id")))

def on_connect(cl, *_):
    for leaf in ("telemetry", "status", "alerts", "rfid", "ack"):
        cl.subscribe(f"iot/{GROUP}/{leaf}", qos=1)
    sync_cards()

def on_message(cl, userdata, msg):
    try:
        ingest(msg.topic.rsplit("/", 1)[1], json.loads(msg.payload))
    except Exception:
        log.exception("message MQTT ignore sur %s", msg.topic)

# ---------------- Machine Learning ----------------
MODEL = None
MODEL_REGISTRY = {}
ACTIVE_MODEL = "random_forest"
MODEL_NAMES = {
    "logistic_regression": "Régression logistique",
    "random_forest": "Random Forest",
    "extra_trees": "Extra Trees",
    "gradient_boosting": "Gradient Boosting",
}
MODEL_CATALOG = []
LAST_PREDICTION = {"available": False, "reason": "pas encore calculee"}

def recent_frame(c):
    rows = c.execute(
        """SELECT date_trunc('minute',"timestamp") AS m,
                  max(value) FILTER (WHERE sensor='presence') AS presence,
                  avg(value) FILTER (WHERE sensor='light') AS light,
                  avg(value) FILTER (WHERE sensor='temperature') AS temperature
           FROM measurements WHERE device_id=%s AND "timestamp" > now() - interval '2 hours'
           AND sensor IN ('presence','light','temperature') GROUP BY m ORDER BY m""", (DEVICE,)).fetchall()
    if not rows:
        return pd.DataFrame()
    df = pd.DataFrame(rows).set_index("m").astype(float)
    df.index = pd.to_datetime(df.index, utc=True).tz_convert(TZ).tz_localize(None)
    df = df[~df.index.duplicated()]
    end = pd.Timestamp.now(tz=TZ).tz_localize(None).floor("1min")
    return df.reindex(pd.date_range(df.index.min(), max(end, df.index.max()), freq="1min"))

def run_prediction():
    global LAST_PREDICTION
    with db() as c:
        df = recent_frame(c)
        # la minute en cours peut etre vide : on s'arrete a la derniere minute mesuree
        if not df.empty and df.iloc[-1].isna().all():
            df = df.iloc[:-1]
        r = predict(df, MODEL_REGISTRY.get(ACTIVE_MODEL, MODEL))
        if r["available"]:
            current = bool(df["presence"].tail(5).max() == 1)
            r["suggestion"] = "Activer le mode veille" if r["probability"] < 0.2 and not current else "Garder le mode confort"
            r["timestamp"] = datetime.now(timezone.utc).isoformat()
            c.execute("INSERT INTO predictions(device_id,model_version,value,label,horizon_min,latency_ms,missing_ratio) "
                      "VALUES(%s,%s,%s,%s,15,%s,%s)", (DEVICE, r["model_version"], r["probability"], r["label"],
                                                      r["latency_ms"], r["missing_ratio"]))
            publish("predictions", r)
    LAST_PREDICTION = r
    return r

def housekeeping(stop):
    last_pred = 0.0
    while not stop.wait(2):
        try:
            with db() as c:
                c.execute("UPDATE commands SET status='expired' WHERE status='sent' AND created_at < now() - interval '10 seconds'")
            if time.time() - last_pred >= float(os.getenv("PREDICT_EVERY", "60")):
                last_pred = time.time()
                run_prediction()
        except Exception:
            log.exception("tache de fond")

@asynccontextmanager
async def lifespan(app):
    global MODEL, MODEL_REGISTRY, MODEL_CATALOG
    init_db()
    MODEL = load_model()
    MODEL_REGISTRY = load_model_registry()
    MODEL = MODEL_REGISTRY.get("random_forest", MODEL)
    MODEL_CATALOG = [
        {
            "id": model_id,
            "name": MODEL_NAMES.get(model_id, model_id),
            **bundle["metrics"],
            "threshold": bundle["threshold"],
        }
        for model_id, bundle in MODEL_REGISTRY.items()
    ]
    client.username_pw_set("backend", os.environ["MQTT_BACKEND_PASSWORD"])
    client.tls_set(ca_certs=os.getenv("MQTT_CA") or None)     # certificat verifie
    client.on_connect, client.on_message = on_connect, on_message
    client.connect_async(os.getenv("MQTT_HOST", "localhost"), int(os.getenv("MQTT_PORT", "8883")))
    client.loop_start()
    stop = threading.Event()
    threading.Thread(target=housekeeping, args=(stop,), daemon=True).start()
    yield
    stop.set(); client.disconnect(); client.loop_stop()

app = FastAPI(title="Smart Home API", version="1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in os.getenv("WEB_ORIGINS", "").split(",")
        if origin.strip()
    ],
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_methods=["GET", "POST", "PUT", "PATCH"],
    allow_headers=["Authorization", "Content-Type"],
)

# ---------------- Securite ----------------
bearer = HTTPBearer()
FAILS: dict[str, list[float]] = {}

def current_user(cred: HTTPAuthorizationCredentials = Depends(bearer)):
    try:
        claims = jwt.decode(cred.credentials, SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "jeton invalide ou expire")
    with db() as c:
        u = c.execute("SELECT id,username,role,active FROM users WHERE id=%s", (int(claims["sub"]),)).fetchone()
    if not u or not u["active"]:
        raise HTTPException(401, "compte inactif ou supprimé")
    return u

def admin(u=Depends(current_user)):
    if u["role"] != "admin":
        raise HTTPException(403, "reserve a l'administrateur")
    return u


def user_features(user_id: int) -> dict[str, bool]:
    with db() as c:
        rows = c.execute(
            "SELECT feature,enabled FROM user_features WHERE user_id=%s", (user_id,)
        ).fetchall()
    saved = {row["feature"]: bool(row["enabled"]) for row in rows}
    return {name: saved.get(name, default) for name, default in DEFAULT_FEATURES.items()}


def save_features(c, user_id: int, features: dict[str, bool]):
    unknown = set(features) - set(MODULE_DEFINITIONS)
    if unknown:
        raise HTTPException(422, f"Modules inconnus : {', '.join(sorted(unknown))}")
    for feature, enabled in features.items():
        c.execute(
            "INSERT INTO user_features(user_id,feature,enabled) VALUES(%s,%s,%s) "
            "ON CONFLICT(user_id,feature) DO UPDATE SET enabled=EXCLUDED.enabled",
            (user_id, feature, bool(enabled)),
        )


def effective_features(user: dict) -> dict[str, bool]:
    saved = user_features(user["id"])
    if user["role"] == "admin":
        # Les administrateurs ont tous les modules par défaut, mais une ligne
        # user_features explicite permet de les désactiver individuellement.
        with db() as c:
            rows = c.execute("SELECT feature,enabled FROM user_features WHERE user_id=%s", (user["id"],)).fetchall()
        saved.update({row["feature"]: bool(row["enabled"]) for row in rows})
        return {name: saved.get(name, True) for name in MODULE_DEFINITIONS}
    return saved


def can_use_feature(user: dict, feature: str) -> bool:
    if feature not in MODULE_DEFINITIONS:
        return False
    return bool(effective_features(user).get(feature, False))


def require_feature(user: dict, feature: str):
    if not can_use_feature(user, feature):
        raise HTTPException(403, f"Le module {feature} est désactivé pour ce compte.")


def public_user(row: dict) -> dict:
    return {
        "id": row["id"], "username": row["username"], "role": row["role"],
        "active": bool(row["active"]), "features": effective_features(row),
    }


def validate_username(username: str):
    if not username.strip() or any(char.isspace() for char in username):
        raise HTTPException(422, "Le nom d’utilisateur ne doit pas contenir d’espaces.")
    return username.strip()


class Login(BaseModel):
    username: str = Field(max_length=40)
    password: str = Field(max_length=100)

class Command(BaseModel):
    actuator: str
    value: str

class AssistantMessage(BaseModel):
    message: str = Field(min_length=1, max_length=1000)

class CardPatch(BaseModel):
    active: bool | None = None
    location: str | None = None

class UserCreate(BaseModel):
    username: str = Field(min_length=2, max_length=40)
    password: str = Field(min_length=8, max_length=100)
    role: Literal["admin", "resident", "invite"] = "invite"
    features: dict[str, bool] = {}

class UserUpdate(BaseModel):
    role: Literal["admin", "resident", "invite"] | None = None
    active: bool | None = None
    password: str | None = Field(default=None, min_length=8, max_length=100)
    features: dict[str, bool] | None = None

class ModelSelection(BaseModel):
    model_id: str = Field(max_length=40)

@app.post("/api/auth/login")
def login(body: Login, request: Request):
    key = f"{request.client.host}|{body.username}"
    FAILS[key] = [t for t in FAILS.get(key, []) if time.time() - t < 60]
    if len(FAILS[key]) >= 5:
        raise HTTPException(429, "trop d'essais, reessayez dans une minute")
    with db() as c:
        u = c.execute("SELECT * FROM users WHERE username=%s", (body.username,)).fetchone()
        if not u or not check_pw(body.password, u["password_hash"]) or not u["active"]:
            FAILS[key].append(time.time())
            add_event(c, "login:echec", f"utilisateur={body.username}")
            c.commit()
            raise HTTPException(401, "identifiants incorrects ou compte inactif")
        add_event(c, "login:ok", f"utilisateur={u['username']}")
    token = jwt.encode({"sub": str(u["id"]), "exp": datetime.now(timezone.utc) + timedelta(hours=2)}, SECRET, algorithm="HS256")
    return {"token": token, "role": u["role"], "username": u["username"], "id": u["id"], "features": effective_features(u)}

# ---------------- API ----------------
@app.get("/api/health")
def health():
    return {"ok": True, "mqtt": client.is_connected()}

@app.get("/api/auth/me")
def auth_me(u=Depends(current_user)):
    return public_user(u)

@app.get("/api/modules")
def modules(u=Depends(current_user)):
    return {"modules": [
        {"id": name, **definition, "enabled": can_use_feature(u, name)}
        for name, definition in MODULE_DEFINITIONS.items()
    ]}

def house_snapshot(u: dict) -> dict:
    """Instantané unique, avec les mêmes filtres pour l'API et l'assistant."""
    with db() as c:
        rows = c.execute('SELECT DISTINCT ON (sensor) sensor,value,unit,"timestamp" FROM measurements WHERE device_id=%s '
                         'ORDER BY sensor,"timestamp" DESC, id DESC', (DEVICE,)).fetchall()
        dev = c.execute("SELECT id,name,last_seen,online,state FROM devices WHERE id=%s", (DEVICE,)).fetchone()
    if not dev:
        raise HTTPException(503, "appareil inconnu")
    if dev["last_seen"] is None or datetime.now(timezone.utc) - dev["last_seen"] > timedelta(seconds=20):
        dev["online"] = False
    measurements = {r["sensor"]: r for r in rows}
    features = effective_features(u)
    if not features["garden"]:
        measurements.pop("soil_moisture", None)
    if not features["air_quality"]:
        measurements.pop("pm25", None)
    return {"device": dev, "measurements": measurements}


@app.get("/api/measurements/latest")
def latest(u=Depends(current_user)):
    return house_snapshot(u)

@app.get("/api/measurements/history")
def history(sensor: str, start: datetime | None = None, end: datetime | None = None, u=Depends(current_user)):
    if sensor not in UNITS:
        raise HTTPException(422, "capteur inconnu")
    if sensor == "soil_moisture":
        require_feature(u, "garden")
    if sensor == "pm25":
        require_feature(u, "air_quality")
    end = end or datetime.now(timezone.utc)
    start = start or end - timedelta(hours=1)
    if end.tzinfo is None or start.tzinfo is None or not timedelta(0) < end - start <= timedelta(days=31):
        raise HTTPException(422, "periode invalide (ISO 8601 avec fuseau, 31 jours maximum)")
    step = max(1, int((end - start).total_seconds() // 300))       # 300 points maximum
    with db() as c:
        rows = c.execute('SELECT to_timestamp(floor(extract(epoch FROM "timestamp")/%s)*%s) AS "timestamp", avg(value) AS value '
                         'FROM measurements WHERE device_id=%s AND sensor=%s AND "timestamp" BETWEEN %s AND %s '
                         "GROUP BY 1 ORDER BY 1", (step, step, DEVICE, sensor, start, end)).fetchall()
    return {"sensor": sensor, "unit": UNITS[sensor], "step_s": step, "points": rows}

@app.get("/api/predictions")
def predictions(limit: int = 50, u=Depends(current_user)):
    with db() as c:
        rows = c.execute('SELECT * FROM predictions WHERE device_id=%s ORDER BY "timestamp" DESC LIMIT %s',
                         (DEVICE, max(1, min(limit, 500)))).fetchall()
    return {"current": LAST_PREDICTION, "history": rows}

@app.get("/api/predictions/models")
def prediction_models(u=Depends(current_user)):
    return {"selected": ACTIVE_MODEL, "models": MODEL_CATALOG}

@app.put("/api/predictions/models")
def select_prediction_model(body: ModelSelection, u=Depends(current_user)):
    global ACTIVE_MODEL
    if body.model_id not in MODEL_REGISTRY:
        raise HTTPException(422, "modele inconnu ou indisponible")
    ACTIVE_MODEL = body.model_id
    return {"selected": ACTIVE_MODEL}

@app.get("/api/assistant/commands")
def assistant_commands(u=Depends(current_user)):
    require_feature(u, "voice_assistant")
    return catalog_for_user(u, effective_features(u))


@app.post("/api/assistant/chat")
def assistant_chat(body: AssistantMessage, u=Depends(current_user)):
    require_feature(u, "voice_assistant")
    features = effective_features(u)
    message = body.message.strip()
    if not message:
        raise HTTPException(422, "Le message ne peut pas être vide.")
    try:
        # Le LLM ne reçoit jamais la clé et ne peut pas publier directement.
        # Une action retournée passe ensuite par /api/commands et son contrôle
        # de droits, ce qui conserve la chaîne MQTT et ses accusés.
        return answer_message(
            message, house_snapshot(u), u, features,
            api_key=os.getenv("GEMINI_API_KEY", ""),
            model=os.getenv("GEMINI_MODEL", "gemini-2.0-flash"),
        )
    except CommandDenied as error:
        raise HTTPException(403, str(error)) from error
    except AssistantError as error:
        raise HTTPException(422, str(error)) from error


@app.post("/api/commands", status_code=202)
def command(body: Command, u=Depends(current_user)):
    if body.actuator not in VALUES or body.value not in VALUES[body.actuator]:
        raise HTTPException(422, "commande invalide")
    if body.actuator == "pump":
        require_feature(u, "garden")
    with db() as c:
        if body.actuator not in RIGHTS[u["role"]]:
            add_event(c, "commande:refus", f"{u['username']} {body.actuator}={body.value}")
            c.commit()
            raise HTTPException(403, "votre role ne permet pas cette commande")
        if not client.is_connected():
            raise HTTPException(503, "broker MQTT indisponible")
        cid = uuid.uuid4().hex
        c.execute("INSERT INTO commands(id,device_id,user_id,actuator,value,status) VALUES(%s,%s,%s,%s,%s,'sent')",
                  (cid, DEVICE, u["id"], body.actuator, body.value))
        add_event(c, "commande", f"{u['username']} {body.actuator}={body.value}")
    publish("commands", {"id": cid, "actuator": body.actuator, "value": body.value, "ts": int(time.time())})
    return {"id": cid, "status": "sent"}

@app.get("/api/commands/{cid}")
def command_status(cid: str, u=Depends(current_user)):
    with db() as c:
        r = c.execute(
            "SELECT id,user_id,actuator,value,status,reason,created_at,acked_at "
            "FROM commands WHERE id=%s", (cid,),
        ).fetchone()
    if not r:
        raise HTTPException(404, "commande inconnue")
    # Le statut contient l'historique d'une action : seul son auteur ou un
    # administrateur peut le consulter, pas tout compte authentifié.
    if r["user_id"] != u["id"] and u["role"] != "admin":
        raise HTTPException(403, "commande reservee a son auteur")
    r.pop("user_id")
    return r

@app.get("/api/events")
def events(limit: int = 30, u=Depends(current_user)):
    sql = 'SELECT id,type,detail,"timestamp" FROM events '
    if u["role"] == "invite":      # un invite ne voit pas le journal des acces
        sql += "WHERE type LIKE 'alerte:%%' "
    with db() as c:
        return c.execute(sql + "ORDER BY id DESC LIMIT %s", (max(1, min(limit, 200)),)).fetchall()

@app.get("/api/users")
def users(u=Depends(admin)):
    with db() as c:
        rows = c.execute("SELECT * FROM users ORDER BY id").fetchall()
    return [public_user(row) for row in rows]


@app.post("/api/users", status_code=201)
def create_user(body: UserCreate, u=Depends(admin)):
    username = validate_username(body.username)
    with db() as c:
        if c.execute("SELECT 1 FROM users WHERE username=%s", (username,)).fetchone():
            raise HTTPException(409, "Ce nom d’utilisateur existe déjà.")
        row = c.execute(
            "INSERT INTO users(username,role,password_hash) VALUES(%s,%s,%s) RETURNING *",
            (username, body.role, hash_pw(body.password)),
        ).fetchone()
        save_features(c, row["id"], body.features)
        add_event(c, "utilisateur", f"{u['username']} a créé {username} ({body.role})")
        c.commit()
    return public_user(row)


@app.patch("/api/users/{user_id}")
def update_user(user_id: int, body: UserUpdate, u=Depends(admin)):
    with db() as c:
        row = c.execute("SELECT * FROM users WHERE id=%s", (user_id,)).fetchone()
        if not row:
            raise HTTPException(404, "utilisateur inconnu")
        next_role = body.role or row["role"]
        next_active = row["active"] if body.active is None else body.active
        if user_id == u["id"] and (next_role != "admin" or not next_active):
            raise HTTPException(400, "Vous ne pouvez pas retirer vos propres droits administrateur.")
        if row["role"] == "admin" and row["active"] and (next_role != "admin" or not next_active):
            other_admins = c.execute(
                "SELECT count(*) AS n FROM users WHERE role='admin' AND active=TRUE AND id<>%s", (user_id,)
            ).fetchone()["n"]
            if not other_admins:
                raise HTTPException(400, "La maison doit conserver au moins un administrateur actif.")
        if body.password:
            c.execute("UPDATE users SET password_hash=%s WHERE id=%s", (hash_pw(body.password), user_id))
        if body.role or body.active is not None:
            c.execute("UPDATE users SET role=%s,active=%s WHERE id=%s", (next_role, next_active, user_id))
        if body.features is not None:
            save_features(c, user_id, body.features)
        if not next_active:
            c.execute("UPDATE cards SET active=FALSE WHERE user_id=%s", (user_id,))
        add_event(c, "utilisateur", f"{u['username']} a mis à jour {row['username']}")
        c.commit()
        sync_cards()
    with db() as c:
        row = c.execute("SELECT * FROM users WHERE id=%s", (user_id,)).fetchone()
    return public_user(row)


@app.delete("/api/users/{user_id}")
def remove_user(user_id: int, u=Depends(admin)):
    # Suppression logique : les commandes et le journal restent imputables.
    with db() as c:
        row = c.execute("SELECT * FROM users WHERE id=%s", (user_id,)).fetchone()
        if not row:
            raise HTTPException(404, "utilisateur inconnu")
        if user_id == u["id"]:
            raise HTTPException(400, "Vous ne pouvez pas retirer votre propre compte.")
        if row["role"] == "admin" and row["active"]:
            other_admins = c.execute(
                "SELECT count(*) AS n FROM users WHERE role='admin' AND active=TRUE AND id<>%s", (user_id,)
            ).fetchone()["n"]
            if not other_admins:
                raise HTTPException(400, "La maison doit conserver au moins un administrateur actif.")
        c.execute("UPDATE users SET active=FALSE WHERE id=%s", (user_id,))
        c.execute("UPDATE cards SET active=FALSE WHERE user_id=%s", (user_id,))
        add_event(c, "utilisateur", f"{u['username']} a retiré {row['username']}")
        c.commit()
        sync_cards()
    return {"id": user_id, "active": False, "deleted": True}


@app.get("/api/cards")
def cards(u=Depends(admin)):
    with db() as c:
        return c.execute("SELECT c.id,c.uid,u.username,u.role,c.active,c.location FROM cards c JOIN users u ON u.id=c.user_id ORDER BY c.id").fetchall()

@app.patch("/api/cards/{card_id}")
def patch_card(card_id: int, body: CardPatch, u=Depends(admin)):
    if body.location is not None and body.location not in CARD_LOCATIONS:
        raise HTTPException(422, "Emplacement inconnu")
    if body.active is None and body.location is None:
        raise HTTPException(422, "Aucune modification demandée")
    with db() as c:
        current = c.execute("SELECT * FROM cards WHERE id=%s", (card_id,)).fetchone()
        if not current:
            raise HTTPException(404, "carte inconnue")
        active = current["active"] if body.active is None else body.active
        location = current["location"] if body.location is None else body.location
        c.execute("UPDATE cards SET active=%s,location=%s WHERE id=%s", (active, location, card_id))
        add_event(c, "carte", f"{u['username']} {'active' if active else 'revoque'} uid={current['uid']}")
    sync_cards()
    return {"id": card_id, "active": active, "location": location}

@app.middleware("http")
async def security_headers(request, call_next):
    r = await call_next(request)
    r.headers["Strict-Transport-Security"] = "max-age=31536000"
    r.headers["X-Content-Type-Options"] = "nosniff"
    r.headers["X-Frame-Options"] = "DENY"
    return r

@app.get("/")
def index():
    return FileResponse(ROOT / "backend/static/index.html")
