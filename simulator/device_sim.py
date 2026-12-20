"""ESP32 virtuel en Python : memes topics, memes regles et memes seuils que firmware/sketch.ino.
Sert aux tests automatiques et a la demo sans Wokwi. Ce n'est PAS l'execution du firmware C++.

Interactif : python simulator/device_sim.py --interactive
  commandes : light 20 | temp 30 | gas 80 | pir 1 | door 1 | badge 01:02:03:04
              click light_salon | click fan | click door | click buzzer | click pump | off
"""
import argparse, json, os, random, secrets, sys, threading, time
import paho.mqtt.client as mqtt

LUX_DARK, TEMP_FAN_ON, TEMP_FAN_OFF, GAS_ALERT, GAS_CLEAR = 100.0, 28.0, 26.0, 60.0, 50.0
ROOM_LIGHT_ACTUATORS = (
    "light_salon", "light_cuisine", "light_salle_de_bain", "light_entree",
    "light_chambre", "light_bureau", "light_gite", "light_garage",
    "light_jardin", "light_piscine",
)
# Ordre des boutons du panneau Wokwi ; les channels I2C sont verifies par
# tests/test_firmware_diagram.py.
LOCAL_BUTTON_ACTUATORS = ROOM_LIGHT_ACTUATORS + ("fan", "door", "buzzer", "pump")

class Device:
    def __init__(self, group="groupe01", host="localhost", port=8883, ca=None, password="", period=5.0):
        self.group, self.id, self.period = group, f"esp32-{group}", period
        self.values = dict(temperature=23.0, humidity=50.0, light=300.0, presence=0, distance=150.0, gas=15.0, door_open=0, soil_moisture=42.0, pm25=8.0)
        self.led = self.fan = self.buzzer = self.gas_alarm = self.air_alarm = self.pump = self.manual = False
        self.room_lights = {actuator: False for actuator in ROOM_LIGHT_ACTUATORS}
        self.door_until = self.last_authorized = 0.0
        # La commande distante reste ouverte jusqu'à une commande closed explicite.
        # Le badge RFID conserve son ouverture temporaire de cinq secondes.
        self.door_command_open = False
        self.last_motion = None
        self.was_open = False
        self.cards = {"01:02:03:04": ("resident", True), "11:22:33:44": ("invite", True), "55:66:77:88": ("invite", False)}
        self.seen, self.seq, self.boot = [], 0, secrets.token_hex(4)
        self.lock = threading.RLock()
        self.stop = threading.Event()
        self.c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=self.id)
        self.c.username_pw_set(self.id, password)
        self.c.tls_set(ca_certs=ca)
        self.c.will_set(self.topic("status"), json.dumps({"device_id": self.id, "online": False}), 1, True)
        self.c.on_connect, self.c.on_message = self._on_connect, self._on_message
        self.host, self.port = host, port

    def topic(self, leaf): return f"iot/{self.group}/{leaf}"
    def msg_id(self):
        self.seq += 1
        return f"{self.id}-{self.boot}-{self.seq}"
    def publish(self, leaf, d, retain=False):
        return self.c.publish(self.topic(leaf), json.dumps(d), qos=1, retain=retain)
    def event(self, leaf, **kw):
        self.publish(leaf, {"msg_id": self.msg_id(), "device_id": self.id, "ts": int(time.time()), **kw})

    def start(self):
        self.c.connect_async(self.host, self.port, keepalive=10)
        self.c.loop_start()
        threading.Thread(target=self._loop, daemon=True).start()

    def close(self):
        self.stop.set(); self.c.disconnect(); self.c.loop_stop()

    def crash(self):
        """Coupure brutale : le broker publie le Last Will."""
        self.stop.set(); self.c.loop_stop(); self.c.socket().close()

    def _on_connect(self, *_):
        self.c.subscribe([(self.topic("commands"), 1), (self.topic("cards"), 1)])
        self.status()

    def status(self):
        self.publish("status", {"device_id": self.id, "online": True, "mode": "manual" if self.manual else "auto"}, True)

    def _on_message(self, c, u, m):
        d = json.loads(m.payload)
        with self.lock:
            if m.topic.endswith("/cards"):
                self.cards = {x["uid"]: (x["role"], x["active"]) for x in d["cards"]}
            else:
                self.command(d)

    def command(self, d):
        cid, a, v = d.get("id"), d.get("actuator"), d.get("value")
        if not cid or cid in self.seen:
            return
        self.seen = (self.seen + [cid])[-16:]
        def ack(status, reason=""):
            self.publish("ack", {"id": cid, "device_id": self.id, "status": status, "reason": reason, "ts": int(time.time())})
        if d.get("ts") and time.time() - d["ts"] > 30:
            return ack("rejected", "commande expiree")
        if a == "mode" and v in ("auto", "manual"):
            self.manual = v == "manual"
            if v == "auto": self.buzzer = False
            self.status()
        elif a == "door" and v in ("open", "closed"):
            if v == "open":
                self.open_door(persistent=True)
            else:
                self.close_door()
        elif a == "pump" and v in ("on", "off"):
            self.manual = True; self.status()
            self.pump = v == "on"
        elif a in ROOM_LIGHT_ACTUATORS and v in ("on", "off"):
            self.manual = True; self.status()
            self.room_lights[a] = v == "on"
            if a == "light_salon":
                self.led = self.room_lights[a]
        elif a in ("led", "fan", "buzzer") and v in ("on", "off"):
            if self.gas_alarm and v == "off" and a != "led":
                return ack("rejected", "alerte gaz : regle locale prioritaire")
            self.manual = True; self.status()
            setattr(self, a, v == "on")
            if a == "led":
                self.room_lights["light_salon"] = self.led
        else:
            return ack("rejected", "commande inconnue")
        ack("done")
        self.telemetry()

    def press_local(self, actuator):
        """Simule une pression stable sur un bouton du panneau Wokwi.

        Comme dans triggerLocalButton du firmware, la pression inverse l'etat
        courant puis passe par command(), avec un identifiant local unique et
        sans timestamp d'expiration. Ce n'est pas une execution du C++.
        """
        if actuator not in LOCAL_BUTTON_ACTUATORS:
            raise ValueError(f"actionneur local inconnu: {actuator}")
        with self.lock:
            if actuator in ROOM_LIGHT_ACTUATORS:
                current = self.led if actuator == "light_salon" else self.room_lights[actuator]
                value = "off" if current else "on"
            elif actuator == "door":
                current = self.door_command_open or time.time() < self.door_until
                value = "closed" if current else "open"
            elif actuator == "buzzer":
                current = self.gas_alarm or self.buzzer
                value = "off" if current else "on"
            else:
                current = self.fan if actuator == "fan" else self.pump
                value = "off" if current else "on"
            return self.command({"id": self.msg_id(), "actuator": actuator, "value": value})

    def open_door(self, persistent=False):
        self.door_until = 0.0 if persistent else time.time() + 5
        if persistent:
            self.door_command_open = True
        self.last_authorized = time.time()

    def close_door(self):
        self.door_command_open = False
        self.door_until = 0.0
        self.last_authorized = time.time()

    def badge(self, uid):
        with self.lock:
            role, ok = self.cards.get(uid, ("inconnu", False))
            if ok: self.open_door()
            self.event("rfid", uid=uid, role=role, granted=ok)
            return ok

    def rules(self):
        with self.lock:
            s, now = self.values, time.time()
            if s["presence"]: self.last_motion = now
            recent = self.last_motion is not None and now - self.last_motion < 30
            if not self.air_alarm and s["pm25"] >= 35:
                self.air_alarm = True
                self.event("alerts", type="air_quality", detail="particules PM2.5 elevees")
            elif self.air_alarm and s["pm25"] < 25:
                self.air_alarm = False
            if not self.gas_alarm and s["gas"] >= GAS_ALERT:
                self.gas_alarm = True
                self.event("alerts", type="gas", detail="indice relatif eleve (simule)")
            elif self.gas_alarm and s["gas"] < GAS_CLEAR:
                self.gas_alarm = self.buzzer = False
                if self.manual: self.fan = False
            t = s["temperature"]
            if not self.manual:
                self.led = bool(recent and s["light"] < LUX_DARK)
                self.room_lights["light_salon"] = self.led
                if t is not None and t >= TEMP_FAN_ON: self.fan = True
            if self.gas_alarm or self.air_alarm: self.fan = True
            elif not self.manual and t is not None and t <= TEMP_FAN_OFF: self.fan = False
            if not self.manual:
                if s["soil_moisture"] < 35: self.pump = True
                elif s["soil_moisture"] > 60: self.pump = False
            if s["door_open"] and not self.was_open and now - self.last_authorized > 15:
                self.event("alerts", type="intrusion", detail="ouverture sans badge autorise")
            self.was_open = bool(s["door_open"])

    def telemetry(self, msg_id=None):
        with self.lock:
            door_active = bool(self.values["door_open"] or self.door_command_open or time.time() < self.door_until)
            values = dict(self.values)
            values["door_open"] = int(door_active)
            actuators = {"led": self.led, "fan": self.fan, "door": door_active,
                         "buzzer": self.gas_alarm or self.buzzer, "pump": self.pump}
            actuators.update(self.room_lights)
            d = {"msg_id": msg_id or self.msg_id(), "device_id": self.id, "ts": int(time.time()), "values": values,
                 "actuators": actuators, "mode": "manual" if self.manual else "auto"}
            return self.publish("telemetry", d)

    def _loop(self):
        last = 0
        while not self.stop.wait(0.1):
            if not self.c.is_connected(): 
                self.rules(); continue
            self.rules()
            if time.time() - last >= self.period:
                last = time.time(); self.telemetry()

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--interactive", action="store_true"); a = ap.parse_args()
    dev = Device(os.getenv("GROUP_ID", "groupe01"), os.getenv("MQTT_HOST", "localhost"), int(os.getenv("MQTT_PORT", "8883")),
                 os.getenv("MQTT_CA") or None, os.environ["MQTT_DEVICE_PASSWORD"])
    dev.start()
    if a.interactive:
        keys = {"light": "light", "temp": "temperature", "gas": "gas", "pir": "presence", "door": "door_open", "dist": "distance", "soil": "soil_moisture", "pm25": "pm25"}
        for line in sys.stdin:
            p = line.split()
            if not p: continue
            if p[0] == "off": dev.crash(); break
            if len(p) == 2 and p[0] == "badge": print("acces" if dev.badge(p[1].upper()) else "refus")
            elif len(p) == 2 and p[0] == "click": dev.press_local(p[1])
            elif len(p) == 2 and p[0] in keys: dev.values[keys[p[0]]] = float(p[1])
            else: print("inconnu")
    else:
        while True:
            time.sleep(2)
            dev.values["temperature"] = round(23 + random.uniform(-.4, .4), 1)
            dev.values["humidity"] = round(50 + random.uniform(-2, 2), 1)
            dev.values["presence"] = int(random.random() < .4)
            dev.values["light"] = round(70 + random.uniform(-20, 20))
