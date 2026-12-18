"""Insere 2 h d'historique SYNTHETIQUE (msg_id 'seed-...') pour demontrer la prediction sans attendre 1 h."""
import os, sys
from pathlib import Path
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
import numpy as np, psycopg
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

rng = np.random.default_rng(7)
now = datetime.now(timezone.utc).replace(second=0, microsecond=0)
dev = "esp32-" + os.getenv("GROUP_ID", "groupe01")
with psycopg.connect(os.environ["DATABASE_URL"]) as c:
    c.execute("INSERT INTO devices(id,name) VALUES(%s,'Maison - salon') ON CONFLICT DO NOTHING", (dev,))
    for i in range(120, 0, -1):
        t = now - timedelta(minutes=i)
        vals = {"presence": (float(rng.random() < .55), "bool"), "light": (float(90 + rng.normal(0, 12)), "lux"),
                "temperature": (float(23 + rng.normal(0, .15)), "°C"), "humidity": (float(50 + rng.normal(0, 1)), "%"),
                "gas": (float(15 + rng.normal(0, 1)), "indice 0-100"), "distance": (150.0, "cm"), "door_open": (0.0, "bool")}
        for s, (v, u) in vals.items():
            c.execute('INSERT INTO measurements(device_id,sensor,value,unit,"timestamp",msg_id) VALUES(%s,%s,%s,%s,%s,%s) '
                      "ON CONFLICT DO NOTHING", (dev, s, v, u, t, f"seed-{int(t.timestamp())}"))
print("120 minutes synthetiques inserees")
