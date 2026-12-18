"""Execute une inference du backend dans un processus separe (memes variables d'environnement)."""
import json, subprocess, sys
from conftest import ROOT
CODE = """
import json, os, time
import backend.app as a
a.MODEL = a.load_model()
a.client.username_pw_set("backend", os.environ["MQTT_BACKEND_PASSWORD"]); a.client.tls_set(ca_certs=os.environ["MQTT_CA"])
a.client.connect("localhost", int(os.environ["MQTT_PORT"])); a.client.loop_start(); time.sleep(.5)
print(json.dumps(a.run_prediction())); time.sleep(.3); a.client.disconnect()
"""
def run(stack):
    env = dict(stack.env)
    out = subprocess.run([sys.executable, "-c", CODE], env=env, cwd=ROOT, capture_output=True, text=True, check=True)
    r = json.loads(out.stdout.strip().splitlines()[-1])
    if r["available"]:   # l'API en cours d'execution recalcule au redemarrage
        stack.stop_api(); stack.env["PREDICT_EVERY"] = "1"; stack.start_api()
    return r
