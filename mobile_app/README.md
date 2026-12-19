# Companion mobile Smart Home

This Flutter companion uses the same Smart Home backend as the web dashboard. It provides login, live sensor readings, predictions, device controls and door open/close commands through `POST /api/commands`.

Set the backend URL at build/run time, for example for an Android emulator:

```sh
flutter run --dart-define=API_BASE_URL=https://10.0.2.2:8443
```

The backend must be reachable from the phone and its development certificate must be trusted by the device/emulator. Sensor values and actuator state come from the API in connected mode; no energy values are fabricated. The web demo remains a separate, explicitly labelled local simulation.
