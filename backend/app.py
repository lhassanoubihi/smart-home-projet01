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

from ml.predict import load_model, load_model_registry, predict

log = logging.getLogger("smarthome")
ROOT = Path(__file__).resolve().parent.parent
DB = os.environ["DATABASE_URL"]
SECRET = os.environ["JWT_SECRET"]
GROUP = os.getenv("GROUP_ID", "groupe01")
DEVICE = f"esp32-{GROUP}"
TZ = ZoneInfo(os.getenv("HOME_TZ", "Africa/Casablanca"))
UNITS = {"temperature": "°C", "humidity": "%", "light": "lux", "presence": "bool",
         "distance": "cm", "gas": "indice 0-100", "door_open": "bool"}
# commandes autorisees par role (controle cote serveur)
RIGHTS = {"admin": {"led", "fan", "buzzer", "door", "mode"}, "resident": {"led", "fan", "buzzer", "door", "mode"},
          "invite": {"led"}}
VALUES = {"led": {"on", "off"}, "fan": {"on", "off"}, "buzzer": {"on", "off"}, "door": {"open", "closed"}, "mode": {"auto", "manual"}}
FAKE_CARDS = [("01:02:03:04", "resident", True), ("11:22:33:44", "invite", True), ("55:66:77:88", "invite", False)]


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
        for uid, owner, active in FAKE_CARDS:
            c.execute("INSERT INTO cards(uid,user_id,active) SELECT %s,id,%s FROM users WHERE username=%s "
                      "ON CONFLICT DO NOTHING", (uid, active, owner))

# ---------------- MQTT ----------------
client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"backend-{GROUP}-{secrets.token_hex(3)}")

def publish(leaf, payload, retain=False):
    return client.publish(f"iot/{GROUP}/{leaf}", json.dumps(payload), qos=1, retain=retain)

def sync_cards():
    with db() as c:
        rows = c.execute("SELECT c.uid,u.role,c.active FROM cards c JOIN users u ON u.id=c.user_id ORDER BY c.id LIMIT 10").fetchall()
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
            for sensor, unit in UNITS.items():
                v = d.get("values", {}).get(sensor)
                v = float(v) if isinstance(v, (int, float)) else None
                c.execute('INSERT INTO measurements(device_id,sensor,value,unit,"timestamp",msg_id) VALUES(%s,%s,%s,%s,%s,%s) '
                          "ON CONFLICT DO NOTHING", (DEVICE, sensor, v, unit, ts, msg_id))
            state = {"actuators": d.get("actuators", {}), "mode": d.get("mode", "auto")}
            c.execute("UPDATE devices SET last_seen=now(), online=TRUE, state=%s WHERE id=%s", (Jsonb(state), DEVICE))
        elif leaf == "alerts":
            add_event(c, f"alerte:{d.get('type','?')}", str(d.get("detail", "")), str(d["msg_id"]), ts)
        elif leaf == "rfid":
            # decision d'acces revue cote serveur
            card = c.execute("SELECT c.active,u.role FROM cards c JOIN users u ON u.id=c.user_id WHERE uid=%s", (d.get("uid"),)).fetchone()
            ok = bool(d.get("granted"))
            detail = f"uid={d.get('uid')} role={card['role'] if card else 'inconnu'}"
            add_event(c, "rfid:acces" if ok else "rfid:refus", detail, str(d["msg_id"]), ts)
            if ok and not (card and card["active"]):
                add_event(c, "alerte:rfid_incoherent", detail + " (acces local avec carte non active)")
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
        u = c.execute("SELECT id,username,role FROM users WHERE id=%s", (int(claims["sub"]),)).fetchone()
    if not u:
        raise HTTPException(401, "utilisateur supprime")
    return u

def admin(u=Depends(current_user)):
    if u["role"] != "admin":
        raise HTTPException(403, "reserve a l'administrateur")
    return u

class Login(BaseModel):
    username: str = Field(max_length=40)
    password: str = Field(max_length=100)

class Command(BaseModel):
    actuator: str
    value: str

class CardPatch(BaseModel):
    active: bool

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
        if not u or not check_pw(body.password, u["password_hash"]):
            FAILS[key].append(time.time())
            add_event(c, "login:echec", f"utilisateur={body.username}")
            c.commit()
            raise HTTPException(401, "identifiants incorrects")
        add_event(c, "login:ok", f"utilisateur={u['username']}")
    token = jwt.encode({"sub": str(u["id"]), "exp": datetime.now(timezone.utc) + timedelta(hours=2)}, SECRET, algorithm="HS256")
    return {"token": token, "role": u["role"]}

# ---------------- API ----------------
@app.get("/api/health")
def health():
    return {"ok": True, "mqtt": client.is_connected()}

@app.get("/api/measurements/latest")
def latest(u=Depends(current_user)):
    with db() as c:
        rows = c.execute('SELECT DISTINCT ON (sensor) sensor,value,unit,"timestamp" FROM measurements WHERE device_id=%s '
                         'ORDER BY sensor,"timestamp" DESC, id DESC', (DEVICE,)).fetchall()
        dev = c.execute("SELECT id,name,last_seen,online,state FROM devices WHERE id=%s", (DEVICE,)).fetchone()
    if dev["last_seen"] is None or datetime.now(timezone.utc) - dev["last_seen"] > timedelta(seconds=20):
        dev["online"] = False
    return {"device": dev, "measurements": {r["sensor"]: r for r in rows}}

@app.get("/api/measurements/history")
def history(sensor: str, start: datetime | None = None, end: datetime | None = None, u=Depends(current_user)):
    if sensor not in UNITS:
        raise HTTPException(422, "capteur inconnu")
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

@app.post("/api/commands", status_code=202)
def command(body: Command, u=Depends(current_user)):
    if body.actuator not in VALUES or body.value not in VALUES[body.actuator]:
        raise HTTPException(422, "commande invalide")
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
        r = c.execute("SELECT id,actuator,value,status,reason,created_at,acked_at FROM commands WHERE id=%s", (cid,)).fetchone()
    if not r:
        raise HTTPException(404, "commande inconnue")
    return r

@app.get("/api/events")
def events(limit: int = 30, u=Depends(current_user)):
    sql = 'SELECT id,type,detail,"timestamp" FROM events '
    if u["role"] == "invite":      # un invite ne voit pas le journal des acces
        sql += "WHERE type LIKE 'alerte:%%' "
    with db() as c:
        return c.execute(sql + "ORDER BY id DESC LIMIT %s", (max(1, min(limit, 200)),)).fetchall()

@app.get("/api/cards")
def cards(u=Depends(admin)):
    with db() as c:
        return c.execute("SELECT c.id,c.uid,u.username,u.role,c.active FROM cards c JOIN users u ON u.id=c.user_id ORDER BY c.id").fetchall()

@app.patch("/api/cards/{card_id}")
def patch_card(card_id: int, body: CardPatch, u=Depends(admin)):
    with db() as c:
        r = c.execute("UPDATE cards SET active=%s WHERE id=%s RETURNING uid", (body.active, card_id)).fetchone()
        if not r:
            raise HTTPException(404, "carte inconnue")
        add_event(c, "carte", f"{u['username']} {'active' if body.active else 'revoque'} uid={r['uid']}")
    sync_cards()
    return {"id": card_id, "active": body.active}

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
