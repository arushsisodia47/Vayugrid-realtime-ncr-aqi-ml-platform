import json
import os
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error

os.makedirs("ml", exist_ok=True)


def main():
    df = pd.read_csv("data/processed/ncr_aqi_clean.csv", parse_dates=["timestamp_ist"])

    fbd = (
        df[df["city"] == "Faridabad"]
        .groupby("timestamp_ist")["pm25"]
        .mean()
        .sort_index()
        .asfreq("h")
        .interpolate(limit=6)
        .dropna()
        .to_frame("pm25")
    )

    # Features available at forecast time (24h before target)
    fbd["hour_sin"] = np.sin(2 * np.pi * fbd.index.hour / 24)
    fbd["hour_cos"] = np.cos(2 * np.pi * fbd.index.hour / 24)
    fbd["dayofweek"] = fbd.index.dayofweek
    fbd["month"] = fbd.index.month
    fbd["lag_24"] = fbd["pm25"].shift(24)
    fbd["lag_25"] = fbd["pm25"].shift(25)
    fbd["lag_48"] = fbd["pm25"].shift(48)
    fbd["rolling_24"] = fbd["pm25"].shift(24).rolling(24).mean()
    fbd["diff_24_48"] = fbd["lag_24"] - fbd["lag_48"]
    fbd["target"] = fbd["pm25"]
    # Predict residual change from yesterday (solves tree extrapolation on winter spikes!)
    fbd["target_delta"] = fbd["target"] - fbd["lag_24"]
    fbd = fbd.dropna()

    features = ["hour_sin", "hour_cos", "dayofweek", "month", "lag_24", "lag_25", "lag_48", "rolling_24", "diff_24_48"]
    X = fbd[features]
    y = fbd["target"]
    y_delta = fbd["target_delta"]

    split_idx = int(len(fbd) * 0.8)
    X_train, X_test = X.iloc[:split_idx], X.iloc[split_idx:]
    y_train, y_test = y.iloc[:split_idx], y.iloc[split_idx:]
    yd_train = y_delta.iloc[:split_idx]
    lag24_test = X_test["lag_24"].values

    # 1. Baseline (t-24h)
    base_mae = mean_absolute_error(y_test, lag24_test)
    base_rmse = np.sqrt(mean_squared_error(y_test, lag24_test))

    # 2. Ridge Regression (linear extrapolation works great on winter spikes)
    ridge = Ridge(alpha=10.0)
    ridge.fit(X_train, y_train)
    ridge_pred = np.clip(ridge.predict(X_test), 0, None)
    r_mae = mean_absolute_error(y_test, ridge_pred)
    r_rmse = np.sqrt(mean_squared_error(y_test, ridge_pred))

    # 3. HistGradientBoosting on delta (change from t-24h)
    hgb = HistGradientBoostingRegressor(max_depth=4, learning_rate=0.05, max_iter=150, random_state=42)
    hgb.fit(X_train, yd_train)
    hgb_pred = np.clip(lag24_test + hgb.predict(X_test), 0, None)
    h_mae = mean_absolute_error(y_test, hgb_pred)
    h_rmse = np.sqrt(mean_squared_error(y_test, hgb_pred))

    print("=== 24-Hour PM2.5 Forecast Backtest (Faridabad) ===")
    print(f"Baseline (t-24h)      | MAE: {base_mae:.2f} | RMSE: {base_rmse:.2f}")
    print(f"Ridge Regression      | MAE: {r_mae:.2f} | RMSE: {r_rmse:.2f}")
    print(f"HistGradBoost (Delta) | MAE: {h_mae:.2f} | RMSE: {h_rmse:.2f}")

    # Pick winner
    if h_mae <= r_mae:
        best_name, best_model, best_mae, best_rmse, best_pred, is_delta = "HistGradientBoosting (Delta)", hgb, h_mae, h_rmse, hgb_pred, True
    else:
        best_name, best_model, best_mae, best_rmse, best_pred, is_delta = "Ridge Regression", ridge, r_mae, r_rmse, ridge_pred, False

    improvement = ((base_mae - best_mae) / base_mae) * 100
    print(f"\nWinner: {best_name} | MAE improvement vs baseline: {improvement:+.1f}%")

    joblib.dump({"model": best_model, "features": features, "is_delta": is_delta}, "ml/model.pkl")
    metrics = {
        "baseline": {"mae": round(float(base_mae), 2), "rmse": round(float(base_rmse), 2)},
        "model": {"name": best_name, "mae": round(float(best_mae), 2), "rmse": round(float(best_rmse), 2)},
        "mae_improvement_pct": round(float(improvement), 1),
        "residual_std": round(float(np.std(y_test.values - best_pred)), 2),
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
    }
    with open("ml/metrics.json", "w") as f:
        json.dump(metrics, f, indent=2)
    print("Saved -> ml/model.pkl and ml/metrics.json")


if __name__ == "__main__":
    main()