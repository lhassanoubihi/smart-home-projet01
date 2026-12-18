"""Genere un dataset SYNTHETIQUE (aucune mesure reelle) : 60 jours, 1 point/minute."""
from pathlib import Path
import numpy as np
import pandas as pd

def generate(start="2026-09-01", days=60, seed=42):
    rng = np.random.default_rng(seed)
    idx = pd.date_range(start, periods=days * 1440, freq="1min")
    occ = np.zeros(len(idx), dtype=int)
    asleep = np.zeros(len(idx), dtype=bool)
    for d in range(days):
        base = d * 1440
        weekend = idx[base].dayofweek >= 5
        wake = int(rng.normal(9.0 if weekend else 6.8, 0.6) * 60)
        sleep = min(1439, int(rng.normal(23.3 if weekend else 22.7, 0.5) * 60))
        occ[base:base + 1440] = 1
        asleep[base:base + wake] = True
        asleep[base + sleep:base + 1440] = True
        outs = []
        if not weekend:
            outs.append((rng.normal(8.0, 0.35), rng.normal(12.3, 0.5)))
            outs.append((rng.normal(13.6, 0.4), rng.normal(17.8, 0.9)))
            if rng.random() < 0.25: outs.append((rng.normal(19.0, .5), rng.normal(20.5, .5)))
        else:
            for _ in range(rng.integers(1, 3)):
                a = rng.uniform(10.5, 19); outs.append((a, a + rng.uniform(0.8, 3)))
        for a, b in outs:
            occ[base + int(a * 60):base + int(max(a, b) * 60)] = 0
    hour = idx.hour + idx.minute / 60
    p_detect = np.where(occ == 0, 0.003, np.where(asleep, 0.03, 0.55))
    presence = (rng.random(len(idx)) < p_detect).astype(float)
    sun = np.clip(np.sin((hour - 6.5) / 12 * np.pi), 0, None) * 400
    lamp = np.where((occ == 1) & ~asleep & (sun < 80), 140, 0)
    light = np.clip(sun * rng.uniform(.75, 1.25, len(idx)) + lamp + rng.normal(8, 3, len(idx)), 0, None)
    temp = 22 + 3 * np.sin((hour - 9) / 24 * 2 * np.pi) + pd.Series(occ).ewm(span=90).mean().values * 1.2 + rng.normal(0, .15, len(idx))
    df = pd.DataFrame({"timestamp": idx, "presence": presence, "light": light.round(1), "temperature": temp.round(2)})
    for col in ["presence", "light", "temperature"]:      # 0,5 % de valeurs manquantes
        df.loc[rng.random(len(df)) < 0.005, col] = np.nan
    return df

if __name__ == "__main__":
    out = Path(__file__).parent / "dataset_synthetique.csv"
    generate().to_csv(out, index=False)
    print(out)
