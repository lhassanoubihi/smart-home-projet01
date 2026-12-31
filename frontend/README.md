# Smart Home · Frontend

Haven is the default React 19 + TypeScript + Tailwind v4 + React Three Fiber + Zustand experience. It includes a procedural furnished house cutaway, pool and garden, three skies, five moments, 13 simulated devices, eight sensors and 13 ESP32 equipment links, room camera travel and energy charts. The production build is a single self-contained `dist/index.html`.

The **Smart Home API** button opens Haven’s own login at `?view=haven-login`, backed by Haven’s backend. The previous Smart Home API dashboard remains available separately at `?view=legacy` and is loaded only when requested. Its center card is a Three.js villa with two furnished wings (bedroom, office, guest studio and garage), a removable roof and complete façade, a furnished cutaway for room views, a pool, terrace, garden and animated entrance door. Use the left dock or camera presets to visit each room and the pool, enter first-person mode, or switch to the interactive SVG plan to control the lights, fan, entrance door and alarm. Floating controls use translucent glass, light line icons and yellow active states.

## Run locally

1. In this directory, install dependencies and start Vite:

   ```sh
   npm install
   npm run dev -- --host 0.0.0.0
   ```

2. Open `http://localhost:5173/` to explore Haven immediately. Its readings and commands are clearly marked as simulated; without a Haven session no API command or MQTT request is sent. Use **Smart Home API** for Haven’s login (`?view=haven-login`), or open the previous dashboard separately at `?view=legacy`. The map-pin toolbar button hides or restores all Haven scene icons. The floating **AI agent** widget works in local demo mode or with an authenticated Haven session and follows Haven’s green/cream palette. The legacy dashboard at `?view=legacy` also has a floating **AI agent** launcher with the legacy purple/amber theme; it reuses the existing `AssistantPanel`, legacy `/api/assistant/chat` endpoint, `smart-home-session`, and account permissions. The original inline legacy assistant remains available.

3. For live data in the historical Smart Home/API dashboard, start PostgreSQL, the MQTT broker, and the backend using the project's backend instructions. Vite proxies the browser's relative `/api` requests to that backend. Haven has a separate optional backend bridge documented in `../haven/README.md`; its relative `/haven-api` proxy targets port 8001.

To use another development backend, set `VITE_API_PROXY_TARGET`. For a production deployment, set `VITE_API_BASE_URL` to the public HTTPS API origin. Do not put credentials or API secrets in Vite environment variables; `VITE_*` values are public in the browser bundle.

If the page reports `ERR_CONNECTION_REFUSED`, Vite is not running. Re-run `npm run dev -- --host 0.0.0.0` from this folder and keep that terminal open. The Vite server and preview server accept the Arena preview hosts through `allowedHosts` in `vite.config.js`.

## Haven standalone house

The separate Haven backend and MQTT configuration are documented in `../haven/README.md`. Haven and the historical Smart Home share the single active Wokwi project in `../shared-wokwi/README.md`, with one ESP32 and separate MQTT clients; the older `haven/wokwi/` files are source references only. Haven uses the `haven/haven01` topic namespace; the historical Smart Home keeps `iot/groupe01`. The Haven login uses the relative `/haven-api` proxy by default; set `VITE_HAVEN_API_BASE_URL` to a public HTTPS API origin in production. Haven’s demo account is `admin` / `haven1234`, configurable with `HAVEN_ADMIN_USERNAME` and `HAVEN_ADMIN_PASSWORD` on the backend. Haven sessions use `haven-session`, separately from the legacy `smart-home-session`.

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
- The previous dashboard retains its PWA source files and dark theme. The new Haven production build is deliberately a single HTML file and does not register a service worker; live API/MQTT data in the legacy dashboard still requires a network connection.

## Demo versus connected data

The Haven demo is a local visualization backed by the shared firmware/Wokwi project in `../shared-wokwi/`; it is not a machine-learning inference service. Its sensor values, commands, alerts and predictions are labelled as simulated. Its solar values are an explicitly marked estimate with documented assumptions (`../docs/SOLAR.md`), not meter readings. In connected mode, sensor values, events, predictions, command rights, and actuator state come from the API; the backend currently provides no real solar measurement, so the solar section remains unavailable unless a future API response includes a real `energy` object. The temperature widget remains read-only because no thermostat command is exposed by the current backend.

## GitHub Pages

The workflow at `../.github/workflows/deploy-pages.yml` builds and publishes this frontend only. Its demo mode works without a backend; live login, API data, and MQTT require the backend to be hosted separately with the deployed site added to its allowed browser origins.

The same dashboard can also be installed as an Android native app through the sibling `../mobile_app/` Flutter project. Build an APK there with `flutter build apk --release` after setting the API URL for a backend reachable from the phone.
