# Smart Home · Frontend

Responsive React dashboard for the Smart Home API. The center card is a furnished Three.js cutaway of the apartment with textured floors, windows, curtains, landscaping, animated fans and a swinging entrance door. Explore it as an orbitable architectural model, use the camera presets, or enter a first-person walk-through with keyboard/mouse or touch controls. Switch back to the interactive SVG plan to focus a room and control the lights, fan, entrance door, and alarm.

## Run locally

1. In this directory, install dependencies and start Vite:

   ```sh
   npm install
   npm run dev -- --host 0.0.0.0
   ```

2. Open `http://localhost:5173/` and choose **Explorer la démo 3D** to explore immediately. The demo displays clearly marked simulated readings and commands; no request is sent to MQTT.

3. For live ESP32 data instead, start PostgreSQL, the MQTT broker, and the backend using the project's backend instructions, ensure the API is available at `http://127.0.0.1:8000`, then sign in with a backend account. The API already allows browser origins on `localhost` and `127.0.0.1`.

To use another API address, copy `.env.example` to `.env.local`, set `VITE_API_BASE_URL`, and restart Vite. Do not put credentials or API secrets in Vite environment variables; `VITE_*` values are public in the browser bundle.

If the page reports `ERR_CONNECTION_REFUSED`, Vite is not running. Re-run `npm run dev -- --host 0.0.0.0` from this folder and keep that terminal open. The Vite server and preview server accept the Arena preview hosts through `allowedHosts` in `vite.config.js`.

## Features

- Interactive SVG floor plan with smoothly animated room focus and non-overlapping in-room controls.
- Furnished 3D cutaway generated from the apartment plan, with orbit controls, camera presets, daylight-responsive lighting, and a first-person walk-through mode for desktop and touch screens.
- Direct light, ventilation, and entrance-door commands in the 3D scene, plus the existing device switches and floor-plan controls.
- Room lighting, fan deceleration, entrance-door swing, alarm indication, landscaping, and a ceiling in walk-through mode.
- A stateful local demo: temperature responds to ventilation, humidity and daylight evolve, presence changes over time, and the entrance door closes automatically after six seconds. Demo commands have a short confirmation delay.
- One-tap **Confort**, **Ventilation**, and **Absence** scenarios. In connected mode these send the same supported actuator commands through the API.
- Live temperature history, a seven-day energy visualization in demo mode, and an activity journal. Real energy data is not invented: the connected view stays empty until the backend supplies energy telemetry.
- Sign-in through `POST /api/auth/login`; authenticated requests use the returned bearer token.
- Live polling of `/api/measurements/latest`, `/api/predictions?limit=1`, `/api/predictions/models`, temperature history, and recent events.
- Command confirmation polling through `/api/commands/{id}`; API failures and rejected commands are shown in the interface.
- Model selection through `PUT /api/predictions/models`, with the four classifiers available in a collapsible comparison.
- Four comparable classifiers (logistic regression, Random Forest, Extra Trees, and Gradient Boosting), each with accuracy, precision, recall, and F1 measured on a held-out synthetic test set. These scores are not guarantees of performance in a real home.
- Installable PWA with a dark theme: on Android use the browser's **Install app** action; on iPhone/iPad use Safari's **Share → Add to Home Screen**. The app shell and demo metrics are cached for offline access; live API/MQTT data still requires a network connection.

## Demo versus connected data

The demo is a local visualization, not a second firmware implementation and not a machine-learning inference service. Its energy values are estimates based on the simulated actuators and are labelled **ESTIMATION DÉMO**. In connected mode, sensor values, events, predictions, command rights, and actuator state come from the API. The temperature widget remains read-only because no thermostat command is exposed by the current backend.

## GitHub Pages

The workflow at `../.github/workflows/deploy-pages.yml` builds and publishes this frontend only. Its demo mode works without a backend; live login, API data, and MQTT require the backend to be hosted separately with the deployed site added to its allowed browser origins.

The same dashboard can also be installed as an Android native app through the sibling `../mobile_app/` Flutter project. Build an APK there with `flutter build apk --release` after setting the API URL for a backend reachable from the phone.
