# Companion mobile Smart Home

This Flutter companion uses the same Smart Home backend as the web dashboard. It provides login, live sensor readings, history, predictions, device controls, command acknowledgements, alerts, RFID administration for administrators, and door open/close commands through `POST /api/commands`.

The legacy `led` switch is explicitly labelled as the **salon** light and reads the `light_salon` telemetry alias when needed. It is not a global control for the ten lighting zones. The **Lumières par pièce** panel and the room explorer expose independent switches for salon, cuisine, salle de bain, entrée, chambre, bureau, gîte, garage, jardin and piscine; the demo keeps those states independent too. Guest permissions remain limited to `led` and `light_salon` on the server; the other mobile controls stay disabled for guests.

The native house maquette supports selection of all ten zones, zoom, roof removal/restoration, six simulated photovoltaic panels, and the same basic commands as the web dashboard. The **Explorer la démo simulée** button provides local sensor, alert, prediction, and solar demonstrations without an API. Demo values are explicitly labelled as simulated; the demo does not invent model evaluation metrics.

Set the backend URL at build/run time, for example for an Android emulator:

```sh
flutter pub get
flutter run --dart-define=API_BASE_URL=https://10.0.2.2:8443
```

The backend must be reachable from the phone and its development certificate must be trusted by the device/emulator. Sensor values and actuator state come from the API in connected mode. The backend currently provides no real solar production measurement, so connected solar energy remains unavailable rather than fabricated. If a future API includes an `energy` object in `GET /api/measurements/latest`, the app displays it with its API/simulated label and units. See [`../docs/SOLAR.md`](../docs/SOLAR.md) for the demo assumptions, formulas, units, and the simulated-versus-measured boundary.

Run the available checks with:

```sh
flutter analyze
flutter test
```
