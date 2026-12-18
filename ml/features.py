"""Variables du modele : MEME code a l'entrainement et a l'inference (pas d'ecart)."""
import numpy as np
import pandas as pd

HORIZON_MIN = 15
FEATURES = ["pir_5", "pir_rate_15", "pir_rate_60", "since_pir", "light", "temperature",
            "temp_delta_15", "hour_sin", "hour_cos", "weekend"]

def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """df : index horaire a la minute (heure locale), colonnes presence, light, temperature.
    Chaque variable n'utilise que le passe et l'instant courant."""
    X = pd.DataFrame(index=df.index)
    p = df["presence"]
    X["pir_5"] = p.rolling(5, min_periods=1).max()
    X["pir_rate_15"] = p.rolling(15, min_periods=1).mean()
    X["pir_rate_60"] = p.rolling(60, min_periods=1).mean()
    pos = pd.Series(np.arange(len(df)), index=df.index)
    X["since_pir"] = (pos - pos.where(p == 1).ffill()).clip(upper=60).fillna(60)
    X["light"] = df["light"].rolling(5, min_periods=1).mean()
    X["temperature"] = df["temperature"].rolling(5, min_periods=1).mean()
    X["temp_delta_15"] = X["temperature"] - X["temperature"].shift(15)
    h = df.index.hour + df.index.minute / 60
    X["hour_sin"] = np.sin(2 * np.pi * h / 24)
    X["hour_cos"] = np.cos(2 * np.pi * h / 24)
    X["weekend"] = (df.index.dayofweek >= 5).astype(int)
    return X[FEATURES]

def build_target(df: pd.DataFrame) -> pd.Series:
    """Presence observee (au moins une detection PIR) dans les 5 min finissant a t+15."""
    w = df["presence"].rolling(5, min_periods=1).max()
    return w.shift(-HORIZON_MIN)
