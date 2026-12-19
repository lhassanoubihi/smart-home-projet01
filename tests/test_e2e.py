"""Tests de bout en bout. Les regles testees sont celles du simulateur Python (voir rapport)."""
import json, os, socket, ssl, statistics, subprocess, sys, time
import httpx, paho.mqtt.client as mqtt, pytest
from conftest import wait, ROOT

def latest(c, h):
    return c.get("/api/measurements/latest", headers=h).json()

def meas(c, h, sensor):
    return latest(c, h)["measurements"].get(sensor, {}).get("value")

def events(c, h):
    return c.get("/api/events?limit=200", headers=h).json()

def send(c, h, actuator, value):
    r = c.post("/api/commands", headers=h, json={"actuator": actuator, "value": value})
    assert r.status_code == 202, r.text
    return wait(lambda: (s := c.get(f"/api/commands/{r.json()['id']}", headers=h).json())["status"] != "sent" and s)

def test_T01_six_capteurs(stack, dev, auth):
    dev.values.update(temperature=24.5, humidity=55, light=250, presence=0, distance=80, gas=20, door_open=0)
    with stack.http() as c:
        for k, v in dict(temperature=24.5, humidity=55, light=250, distance=80, gas=20, door_open=0, presence=0).items():
            wait(lambda: meas(c, auth["admin"], k) == v)

def test_T02_obscurite_et_presence(stack, dev, auth):
    dev.manual = False; dev.last_motion = None
    dev.values.update(light=30, presence=0); time.sleep(.5)
    assert dev.led is False                       # sombre mais personne
    dev.values.update(presence=1); wait(lambda: dev.led)
    dev.values.update(light=400); wait(lambda: not dev.led)
    dev.values.update(presence=0)

def test_T03_ventilation_hysteresis(stack, dev, auth):
    dev.values["temperature"] = 29; wait(lambda: dev.fan)
    dev.values["temperature"] = 27; time.sleep(.5); assert dev.fan
    dev.values["temperature"] = 25; wait(lambda: not dev.fan)

def test_T04_commande_et_accuse(stack, dev, auth):
    with stack.http() as c:
        assert send(c, auth["resident"], "led", "on")["status"] == "done" and dev.led
        assert send(c, auth["resident"], "mode", "auto")["status"] == "done" and not dev.manual

def test_T04b_porte_ouverte_puis_fermee_sans_alarme(stack, dev, auth):
    dev.buzzer = False
    with stack.http() as c:
        assert send(c, auth["resident"], "door", "open")["status"] == "done"
        assert dev.door_command_open
        wait(lambda: meas(c, auth["admin"], "door_open") == 1)
        assert dev.buzzer is False
        assert send(c, auth["resident"], "door", "closed")["status"] == "done"
        assert not dev.door_command_open
        wait(lambda: meas(c, auth["admin"], "door_open") == 0)
        assert dev.buzzer is False

def test_T05_roles(stack, dev, auth):
    with stack.http() as c:
        assert c.post("/api/commands", headers=auth["invite"], json={"actuator": "door", "value": "open"}).status_code == 403
        assert c.post("/api/commands", headers=auth["resident"], json={"actuator": "led", "value": "boom"}).status_code == 422
        assert c.get("/api/cards", headers=auth["resident"]).status_code == 403
        assert c.get("/api/measurements/latest").status_code in (401, 403)
        assert all(e["type"].startswith("alerte:") for e in events(c, auth["invite"]))

def test_T06_alerte_gaz_prioritaire(stack, dev, auth):
    dev.values["gas"] = 85
    with stack.http() as c:
        wait(lambda: any(e["type"] == "alerte:gas" for e in events(c, auth["admin"])))
        assert dev.fan and dev.gas_alarm
        r = send(c, auth["admin"], "fan", "off")
        assert r["status"] == "rejected" and dev.fan
    dev.values["gas"] = 15; wait(lambda: not dev.gas_alarm)
    with stack.http() as c:
        send(c, auth["admin"], "mode", "auto")

def test_T07_rfid_acces_et_refus(stack, dev, auth):
    assert dev.badge("01:02:03:04") is True       # resident
    assert dev.badge("AA:BB:CC:DD") is False      # inconnu
    assert dev.badge("55:66:77:88") is False      # revoque
    with stack.http() as c:
        wait(lambda: sum(e["type"] == "rfid:refus" for e in events(c, auth["admin"])) >= 2)
        assert any(e["type"] == "rfid:acces" for e in events(c, auth["admin"]))

def test_T08_revocation_a_distance(stack, dev, auth):
    with stack.http() as c:
        card = next(x for x in c.get("/api/cards", headers=auth["admin"]).json() if x["uid"] == "11:22:33:44")
        c.patch(f"/api/cards/{card['id']}", headers=auth["admin"], json={"active": False})
        wait(lambda: dev.cards["11:22:33:44"][1] is False)
        assert dev.badge("11:22:33:44") is False
        c.patch(f"/api/cards/{card['id']}", headers=auth["admin"], json={"active": True})
        wait(lambda: dev.cards["11:22:33:44"][1])

def test_T09_contact_intrusion(stack, dev, auth):
    dev.last_authorized = 0; dev.values["door_open"] = 1
    with stack.http() as c:
        wait(lambda: any(e["type"] == "alerte:intrusion" for e in events(c, auth["admin"])))
    dev.values["door_open"] = 0

def test_T10_deduplication(stack, dev, auth):
    for _ in range(3):
        dev.telemetry(msg_id="dup-test-1").wait_for_publish(5)
    time.sleep(1)
    import psycopg
    with psycopg.connect(stack.dburl) as c:
        # Sept capteurs historiques + humidité du sol + PM2.5.
        assert c.execute("SELECT count(*) FROM measurements WHERE msg_id='dup-test-1'").fetchone()[0] == 9

def test_T11_mqtt_tls_et_acl(stack):
    def connect(user, pw, ca):
        out = []
        cl = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
        cl.username_pw_set(user, pw); cl.tls_set(ca_certs=ca)
        cl.on_connect = lambda c, u, f, rc, p: out.append(rc)
        cl.connect("localhost", stack.mq_port); cl.loop_start()
        wait(lambda: out)
        return cl, out[0]
    with pytest.raises(ssl.SSLCertVerificationError):      # CA systeme : certificat refuse
        connect("backend", stack.pw["backend"], None)
    with pytest.raises(Exception):                          # sans TLS
        s = socket.create_connection(("localhost", stack.mq_port), 2)
        s.sendall(b"\x10\x0c\x00\x04MQTT\x04\x02\x00\x3c\x00\x00")
        if not s.recv(4).startswith(b"\x20"): raise ConnectionError("refuse")
    cl, rc = connect("backend", "mauvais", stack.ca); assert rc.is_failure; cl.loop_stop()
    # ACL : l'appareil ne peut pas publier de commande
    spy, _ = connect("backend", stack.pw["backend"], stack.ca); got = []
    spy.on_message = lambda c, u, m: got.append(m.payload)
    spy.subscribe("iot/groupe01/predictions", 1)
    esp, _ = connect("esp32-groupe01", stack.pw["device"], stack.ca)
    esp.publish("iot/groupe01/predictions", "intrus", qos=1).wait_for_publish(5); time.sleep(1)
    assert b"intrus" not in got
    spy.publish("iot/groupe01/predictions", "ok", qos=1); wait(lambda: b"ok" in got)
    spy.loop_stop(); esp.loop_stop()

def test_T12_https_et_login(stack):
    with pytest.raises(httpx.ConnectError):
        httpx.get(f"https://localhost:{stack.api_port}/api/health")          # CA inconnue
    with pytest.raises(httpx.HTTPError):
        httpx.get(f"http://localhost:{stack.api_port}/api/health")           # pas de HTTP clair
    with stack.http() as c:
        assert "max-age" in c.get("/api/health").headers["strict-transport-security"]
        codes = [c.post("/api/auth/login", json={"username": "x", "password": "y"}).status_code for _ in range(6)]
        assert codes == [401] * 5 + [429]

def test_T13_persistance_apres_redemarrage(stack, dev, auth):
    with stack.http() as c:
        before = len(c.get("/api/measurements/history?sensor=temperature", headers=auth["admin"]).json()["points"])
    stack.stop_api(); stack.start_api()
    with stack.http() as c:
        after = c.get("/api/measurements/history?sensor=temperature", headers=auth["admin"]).json()["points"]
    assert before > 0 and len(after) >= before

def test_T14_deconnexion_last_will(stack, dev, auth):
    dev.close()
    d2 = stack.device()
    with stack.http() as c:
        wait(lambda: latest(c, auth["admin"])["device"]["online"])
        d2.crash()
        wait(lambda: not latest(c, auth["admin"])["device"]["online"], 25)
        wait(lambda: any(e["type"] == "offline" for e in events(c, auth["admin"])))
        cid = c.post("/api/commands", headers=auth["admin"], json={"actuator": "led", "value": "on"}).json()["id"]
        wait(lambda: c.get(f"/api/commands/{cid}", headers=auth["admin"]).json()["status"] == "expired", 25)

def test_T15_latence(stack, auth):
    d = stack.device(); times = []
    try:
        with stack.http() as c:
            for i in range(20):
                t0 = time.perf_counter()
                cid = c.post("/api/commands", headers=auth["admin"], json={"actuator": "led", "value": "on" if i % 2 else "off"}).json()["id"]
                wait(lambda: c.get(f"/api/commands/{cid}", headers=auth["admin"]).json()["status"] == "done", step=0.005)
                times.append((time.perf_counter() - t0) * 1000)
    finally:
        d.close()
    med, mx = statistics.median(times), max(times)
    (ROOT / "tests/latency.json").write_text(json.dumps({"n": 20, "median_ms": round(med, 1), "max_ms": round(mx, 1)}))
    assert mx < 3000

def test_T16_ml_indisponible_puis_disponible(stack, auth):
    import psycopg
    sys.path.insert(0, str(ROOT))
    import backend_ml_probe as probe
    time.sleep(1.5)            # laisser arriver les derniers messages du test precedent
    with psycopg.connect(stack.dburl) as c:
        c.execute("DELETE FROM measurements")
    r = probe.run(stack)
    assert r["available"] is False and "aucune" in r["reason"]
    subprocess.run([sys.executable, str(ROOT / "scripts/seed_history.py")], env=stack.env, check=True, capture_output=True)
    r = probe.run(stack)
    assert r["available"] and 0 <= r["probability"] <= 1 and r["model_version"] == "presence-v1.0"
    (ROOT / "tests/ml_runtime.json").write_text(json.dumps(r))
    with stack.http() as c:
        assert c.get("/api/predictions", headers=auth["admin"]).json()["history"]

def test_T17_select_prediction_model(stack, auth):
    with stack.http() as c:
        headers = auth["resident"]
        response = c.get("/api/predictions/models", headers=headers)
        assert response.status_code == 200
        models = response.json()["models"]
        assert {model["id"] for model in models} == {
            "random_forest",
            "logistic_regression",
            "extra_trees",
            "gradient_boosting",
        }
        for model in models:
            assert model["test_samples"] > 0
            assert all(0 <= model[key] <= 1 for key in ("accuracy", "precision", "recall", "f1"))
        selected = c.put(
            "/api/predictions/models",
            headers=headers,
            json={"model_id": "logistic_regression"},
        )
        assert selected.status_code == 200
        assert selected.json()["selected"] == "logistic_regression"
        assert c.get("/api/predictions/models", headers=headers).json()["selected"] == "logistic_regression"
        assert c.put(
            "/api/predictions/models",
            headers=headers,
            json={"model_id": "unknown"},
        ).status_code == 422
        assert c.put(
            "/api/predictions/models",
            headers=headers,
            json={"model_id": "random_forest"},
        ).status_code == 200
