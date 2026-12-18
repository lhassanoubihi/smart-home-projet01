"""Demarre une vraie pile : PostgreSQL (base de test vide), Mosquitto/TLS, API HTTPS, ESP32 virtuel."""
import os, secrets, shutil, socket, subprocess, sys, tempfile, time
from pathlib import Path
import httpx, pytest
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from simulator.device_sim import Device

PGBIN = Path(os.getenv("PGBIN", "/usr/lib/postgresql/16/bin"))

def port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p

def wait(cond, timeout=20, step=0.1):
    end = time.time() + timeout
    while time.time() < end:
        try:
            r = cond()
            if r: return r
        except Exception:
            pass
        time.sleep(step)
    raise AssertionError("delai depasse")

class Stack:
    def __init__(self, d):
        self.d, self.procs = d, {}
        self.pw = {k: secrets.token_urlsafe(10) for k in ("admin", "resident", "invite", "backend", "device")}
        self.pg_port, self.mq_port, self.api_port = port(), port(), port()

    def asuser(self, cmd):
        # PostgreSQL refuse de tourner en root
        return (["runuser", "-u", "postgres", "--"] + cmd) if os.geteuid() == 0 else cmd

    def start(self):
        d = self.d
        os.chmod(d, 0o755)
        pg = d / "pg"; pg.mkdir(); 
        if os.geteuid() == 0: shutil.chown(pg, "postgres")
        subprocess.run(self.asuser([str(PGBIN / "initdb"), "-D", str(pg / "data"), "-A", "trust", "-U", "postgres"]), check=True, capture_output=True)
        subprocess.run(self.asuser([str(PGBIN / "pg_ctl"), "-D", str(pg / "data"), "-o", f"-p {self.pg_port} -k {pg}", "-l", str(pg / "log"), "-w", "start"]), check=True, capture_output=True)
        self.dburl = f"postgresql://postgres@127.0.0.1:{self.pg_port}/postgres"
        subprocess.run(["sh", str(ROOT / "scripts/gen_certs.sh"), str(d / "certs")], check=True, capture_output=True)
        self.ca = str(d / "certs/ca.crt")
        pf = d / "certs/passwd"; pf.touch()
        for u, p in (("backend", self.pw["backend"]), ("esp32-groupe01", self.pw["device"])):
            subprocess.run(["mosquitto_passwd", "-b", str(pf), u, p], check=True, capture_output=True)
        pf.chmod(0o644)
        conf = (ROOT / "broker/mosquitto.conf").read_text().replace("8883", str(self.mq_port))
        conf = conf.replace("certs/", f"{d}/certs/").replace("broker/acl", str(d / "acl"))
        (d / "acl").write_text((ROOT / "broker/acl").read_text()); (d / "mosquitto.conf").write_text(conf)
        self.spawn("mq", ["mosquitto", "-c", str(d / "mosquitto.conf")])
        self.env = dict(os.environ, DATABASE_URL=self.dburl, JWT_SECRET=secrets.token_hex(32), MQTT_HOST="localhost",
                        MQTT_PORT=str(self.mq_port), MQTT_CA=self.ca, MQTT_BACKEND_PASSWORD=self.pw["backend"],
                        ADMIN_PASSWORD=self.pw["admin"], RESIDENT_PASSWORD=self.pw["resident"], INVITE_PASSWORD=self.pw["invite"],
                        PREDICT_EVERY="3600", GROUP_ID="groupe01")
        self.start_api()

    def spawn(self, name, cmd, env=None):
        log = open(self.d / f"{name}.log", "a")
        self.procs[name] = subprocess.Popen(cmd, stdout=log, stderr=log, cwd=ROOT, env=env)

    def start_api(self):
        c = self.d / "certs"
        self.spawn("api", [sys.executable, "-m", "uvicorn", "backend.app:app", "--port", str(self.api_port),
                           "--ssl-keyfile", str(c / "server.key"), "--ssl-certfile", str(c / "server.crt"), "--timeout-graceful-shutdown", "3"], env=self.env)
        wait(lambda: self.http().get("/api/health").json()["mqtt"], 30)

    def stop_api(self):
        p = self.procs.pop("api"); p.terminate(); p.wait(15)

    def http(self):
        return httpx.Client(base_url=f"https://localhost:{self.api_port}", verify=self.ssl(), timeout=10)

    def ssl(self):
        import ssl
        return ssl.create_default_context(cafile=self.ca)

    def device(self, period=0.5):
        dev = Device(port=self.mq_port, ca=self.ca, password=self.pw["device"], period=period)
        dev.start(); wait(lambda: dev.c.is_connected())
        return dev

    def stop(self):
        for p in self.procs.values():
            p.terminate(); p.wait(15)
        subprocess.run(self.asuser([str(PGBIN / "pg_ctl"), "-D", str(self.d / "pg/data"), "-m", "immediate", "stop"]), capture_output=True)

@pytest.fixture(scope="session")
def stack():
    d = Path(tempfile.mkdtemp(prefix="sh_", dir="/tmp"))
    s = Stack(d)
    try:
        s.start(); yield s
    finally:
        s.stop(); shutil.rmtree(d, ignore_errors=True)

@pytest.fixture(scope="session")
def dev(stack):
    d = stack.device(); yield d; d.close()

@pytest.fixture(scope="session")
def auth(stack):
    tokens = {}
    with stack.http() as c:
        for role in ("admin", "resident", "invite"):
            r = c.post("/api/auth/login", json={"username": role, "password": stack.pw[role]})
            tokens[role] = {"Authorization": "Bearer " + r.json()["token"]}
    return tokens
