# Smart Home · Frontend

Responsive React dashboard for the Smart Home API. The center card is a Three.js villa with two furnished wings (bedroom, office, guest studio and garage), a removable roof and complete façade, a furnished cutaway for room views, a pool, terrace, garden and animated entrance door. Use the left dock or camera presets to visit each room and the pool, enter first-person mode, or switch to the interactive SVG plan to control the lights, fan, entrance door and alarm. Floating controls use translucent glass, light line icons and yellow active states.

## Run locally

1. In this directory, install dependencies and start Vite:

   ```sh
   npm install
   npm run dev -- --host 0.0.0.0
   ```

2. Open `http://localhost:5173/` and choose **Explorer la démo 3D** to explore immediately. The demo displays clearly marked simulated readings and commands; no request is sent to MQTT.

3. For live ESP32 data instead, start PostgreSQL, the MQTT broker, and the backend using the project's backend instructions. Vite proxies the browser's relative `/api` requests to the backend on port 8000; sign in with a backend account.

To use another development backend, set `VITE_API_PROXY_TARGET`. For a production deployment, set `VITE_API_BASE_URL` to the public HTTPS API origin. Do not put credentials or API secrets in Vite environment variables; `VITE_*` values are public in the browser bundle.

If the page reports `ERR_CONNECTION_REFUSED`, Vite is not running. Re-run `npm run dev -- --host 0.0.0.0` from this folder and keep that terminal open. The Vite server and preview server accept the Arena preview hosts through `allowedHosts` in `vite.config.js`.

## Features

- Interactive SVG floor plan with smoothly animated room focus and non-overlapping in-room controls.
- Furnished 3D villa and cutaway generated from the apartment plan, expanded with connected bedroom/office and guest/garage wings, with orbit controls, precise room/pool camera presets, daylight-responsive lighting, and a first-person walk-through mode for desktop and touch screens.
- Direct light, ventilation, and entrance-door commands in the 3D scene, plus the existing device switches and floor-plan controls. The door opens and closes with `open`/`closed` and does not trigger the buzzer.
- Room lighting, fan deceleration, entrance-door swing, alarm indication, a pool with terrace and furniture, landscaping, and a roof in exterior/walk-through views.
- A stateful local demo: temperature responds to ventilation, humidity and daylight evolve, and presence changes over time. The entrance door stays in the requested state until explicitly opened or closed. Demo commands have a short confirmation delay.
- One-tap **Confort**, **Ventilation**, and **Absence** scenarios, plus a clearly labelled **Alerte air** simulation in demo mode. In connected mode these send the same supported actuator commands through the API.
- Live sensor history, an activity journal, and a clearly labelled simulated solar estimate in demo mode. Connected mode stays unavailable until a real solar measurement is supplied; no energy values are invented. See `../docs/SOLAR.md` for assumptions and units.
- Sign-in through `POST /api/auth/login`; authenticated requests use the returned bearer token.
- Live polling of `/api/measurements/latest`, `/api/predictions?limit=1`, `/api/predictions/models`, temperature history, and recent events.
- Command confirmation polling through `/api/commands/{id}`; API failures and rejected commands are shown in the interface.
- Model selection through `PUT /api/predictions/models`, with the four classifiers available in a collapsible comparison.
- Four comparable classifiers (logistic regression, Random Forest, Extra Trees, and Gradient Boosting), each with accuracy, precision, recall, and F1 measured on a held-out synthetic test set. These scores are not guarantees of performance in a real home.
- Installable PWA with a dark theme: on Android use the browser's **Install app** action; on iPhone/iPad use Safari's **Share → Add to Home Screen**. The app shell and demo metrics are cached for offline access; live API/MQTT data still requires a network connection.

## Demo versus connected data

The demo is a local visualization, not a second firmware implementation and not a machine-learning inference service. Its sensor values, commands, alerts and predictions are labelled as simulated. Its solar values are an explicitly marked estimate with documented assumptions (`../docs/SOLAR.md`), not meter readings. In connected mode, sensor values, events, predictions, command rights, and actuator state come from the API; the backend currently provides no real solar measurement, so the solar section remains unavailable unless a future API response includes a real `energy` object. The temperature widget remains read-only because no thermostat command is exposed by the current backend.

## GitHub Pages

The workflow at `../.github/workflows/deploy-pages.yml` builds and publishes this frontend only. Its demo mode works without a backend; live login, API data, and MQTT require the backend to be hosted separately with the deployed site added to its allowed browser origins.

The same dashboard can also be installed as an Android native app through the sibling `../mobile_app/` Flutter project. Build an APK there with `flutter build apk --release` after setting the API URL for a backend reachable from the phone.
