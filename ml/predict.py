"""Inference : charge le modele versionne et calcule la probabilite de presence a +15 min."""
import time
from pathlib import Path
import joblib
import pandas as pd
try:
    from .features import build_features
except ImportError:
    from features import build_features

MODEL_PATH = Path(__file__).parent / "model.joblib"
REGISTRY_PATH = Path(__file__).parent / "model_registry.joblib"
MIN_COVERAGE = 0.8      # au moins 48 des 60 dernieres minutes

def load_model():
    return joblib.load(MODEL_PATH)

def load_model_registry():
    return joblib.load(REGISTRY_PATH)

def predict(df: pd.DataFrame, bundle) -> dict:
    """df : index a la minute, colonnes presence/light/temperature, finissant maintenant."""
    t0 = time.perf_counter()
    if df.empty:
        return {"available": False, "reason": "aucune mesure"}
    df = df.asfreq("1min")
    last = df.tail(60)
    coverage = float(last["presence"].notna().sum()) / 60
    if coverage < MIN_COVERAGE:
        return {"available": False, "reason": f"historique insuffisant ({coverage:.0%} de la derniere heure)"}
    X = build_features(df).tail(1)
    proba = float(bundle["model"].predict_proba(X)[0, 1])
    stats = bundle["train_stats"]        # derive simple : ecart a l'entrainement (en ecarts-types)
    drift = {c: round(abs(float(last[c].mean()) - stats[c][0]) / stats[c][1], 2) for c in ("light", "temperature")}
    return {"available": True, "probability": proba, "label": int(proba >= bundle["threshold"]),
            "model_version": bundle["version"], "horizon_min": 15, "missing_ratio": round(1 - coverage, 3),
            "drift": drift, "latency_ms": round((time.perf_counter() - t0) * 1000, 1)}
