"""Train the selectable prediction models from the synthetic training dataset."""
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import ExtraTreesClassifier, HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from .features import HORIZON_MIN, build_features, build_target

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "model_registry.joblib"
METRICS_OUTPUT = ROOT / "model_metrics.json"
FRONTEND_METRICS_OUTPUT = ROOT.parent / "frontend" / "public" / "model_metrics.json"
MODEL_NAMES = {
    "logistic_regression": "Régression logistique",
    "random_forest": "Random Forest",
    "extra_trees": "Extra Trees",
    "gradient_boosting": "Gradient Boosting",
}
MODELS = {
    "logistic_regression": make_pipeline(
        SimpleImputer(strategy="median"),
        StandardScaler(),
        LogisticRegression(max_iter=1000),
    ),
    "random_forest": make_pipeline(
        SimpleImputer(strategy="median"),
        RandomForestClassifier(
            n_estimators=100,
            min_samples_leaf=50,
            max_depth=12,
            random_state=0,
            n_jobs=-1,
        ),
    ),
    "extra_trees": make_pipeline(
        SimpleImputer(strategy="median"),
        ExtraTreesClassifier(
            n_estimators=140,
            min_samples_leaf=40,
            max_depth=14,
            max_features="sqrt",
            random_state=0,
            n_jobs=-1,
        ),
    ),
    "gradient_boosting": make_pipeline(
        SimpleImputer(strategy="median"),
        HistGradientBoostingClassifier(
            max_iter=120,
            learning_rate=0.08,
            max_leaf_nodes=15,
            min_samples_leaf=40,
            l2_regularization=1.0,
            random_state=0,
        ),
    ),
}


def train_registry() -> dict:
    df = pd.read_csv(ROOT / "dataset_synthetique.csv", parse_dates=["timestamp"])
    df = df.set_index("timestamp")
    features, target = build_features(df), build_target(df)
    valid = target.notna()
    features, target = features[valid], target[valid].astype(int)
    count = len(features)
    train_end, validation_end = int(0.70 * count), int(0.85 * count)
    train = slice(0, train_end - HORIZON_MIN)
    validation = slice(train_end, validation_end - HORIZON_MIN)
    test = slice(validation_end, count - HORIZON_MIN)
    X_train, y_train = features.iloc[train], target.iloc[train]
    X_validation, y_validation = features.iloc[validation], target.iloc[validation]
    X_test, y_test = features.iloc[test], target.iloc[test]
    stats = {
        column: (
            float(df[column].iloc[:train_end].mean()),
            float(df[column].iloc[:train_end].std()),
        )
        for column in ("light", "temperature")
    }

    registry = {}
    thresholds = np.arange(0.20, 0.81, 0.01)
    for model_id, model in MODELS.items():
        model.fit(X_train, y_train)
        probabilities = model.predict_proba(X_validation)[:, 1]
        validation_f1 = [
            f1_score(y_validation, probabilities >= value, zero_division=0)
            for value in thresholds
        ]
        threshold = round(float(thresholds[int(np.argmax(validation_f1))]), 2)
        test_probabilities = model.predict_proba(X_test)[:, 1]
        test_labels = (test_probabilities >= threshold).astype(int)
        metrics = {
            "accuracy": round(float(accuracy_score(y_test, test_labels)), 4),
            "precision": round(float(precision_score(y_test, test_labels, zero_division=0)), 4),
            "recall": round(float(recall_score(y_test, test_labels, zero_division=0)), 4),
            "f1": round(float(f1_score(y_test, test_labels, zero_division=0)), 4),
            "test_samples": int(len(y_test)),
        }
        registry[model_id] = {
            "model": model,
            "threshold": threshold,
            "version": (
                "presence-v1.0"
                if model_id == "random_forest"
                else f"presence-{model_id}-v1.0"
            ),
            "features": list(features.columns),
            "train_stats": stats,
            "metrics": metrics,
        }

    metrics_document = {
        "evaluation": "holdout_synthetic_test",
        "test_samples": int(len(y_test)),
        "models": [
            {
                "id": model_id,
                "name": MODEL_NAMES[model_id],
                "threshold": bundle["threshold"],
                **bundle["metrics"],
            }
            for model_id, bundle in registry.items()
        ],
    }
    joblib.dump(registry, OUTPUT, compress=3)
    metrics_json = json.dumps(metrics_document, ensure_ascii=False, indent=2) + "\n"
    METRICS_OUTPUT.write_text(metrics_json, encoding="utf-8")
    FRONTEND_METRICS_OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    FRONTEND_METRICS_OUTPUT.write_text(metrics_json, encoding="utf-8")
    return registry


if __name__ == "__main__":
    trained = train_registry()
    print(f"Saved {', '.join(trained)} to {OUTPUT}")
