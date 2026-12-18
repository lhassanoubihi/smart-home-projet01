# Smart Home · Frontend

Responsive React dashboard for the Smart Home API. Its center card turns the existing SVG apartment layout into a furnished Three.js cutaway with textured floors, windows, lighting, and room furniture. Explore it as an orbitable architectural model or enter a first-person walk-through with keyboard/mouse or touch controls. Switch back to the interactive SVG plan to focus a room and control the lights, fan, entrance door, and alarm. The scene reacts to the existing ESP32/MQTT actuator state and API. A local demo mode is also available without an account, API, MQTT broker, or ESP32.

The light buttons share the `led` actuator, ventilation uses `fan`, the entrance button sends the API's supported `door=open` command, and the alert uses `buzzer`. Visual command feedback is optimistic while the UI waits for the next device state; API failures revert it. The temperature widget is read-only, and the energy chart stays empty until the backend receives energy telemetry.

## Run locally

1. In this directory, install dependencies and start Vite:

   ```sh
   npm install
   npm run dev -- --host 127.0.0.1
   ```

2. Open `http://127.0.0.1:5173/` and choose **Lancer la démonstration** to explore immediately. The demo displays clearly marked simulated readings and commands; no request is sent to MQTT.

3. For live ESP32 data instead, start PostgreSQL, the MQTT broker, and the backend using the project's backend instructions, ensure the API is available at `http://127.0.0.1:8000`, then sign in with a backend account. The API already allows browser origins on `localhost` and `127.0.0.1`.

To use another API address, copy `.env.example` to `.env.local`, set `VITE_API_BASE_URL`, and restart Vite. Do not put credentials or API secrets in Vite environment variables; `VITE_*` values are public in the browser bundle.

If the page reports `ERR_CONNECTION_REFUSED`, Vite is not running. Re-run `npm run dev -- --host 127.0.0.1` from this folder and keep that terminal open.

## Features

- Interactive SVG floor plan with smoothly animated room focus and non-overlapping in-room controls.
- Furnished 3D cutaway generated from the apartment plan, with orbit controls and a first-person walk-through mode for desktop and touch screens.
- Room lighting, fan, front door, and alarm visuals follow live actuator state; sensor values remain API-driven.
- Warm radial room lighting; fan deceleration; entrance-door swing arc; and a pulsing alarm ring.
- Sign-in through `POST /api/auth/login`; authenticated requests use the returned bearer token.
- Live polling of `/api/measurements/latest`, `/api/predictions?limit=1`, and `/api/predictions/models`.
- Model selection through `PUT /api/predictions/models`.
- Four comparable classifiers (logistic regression, Random Forest, Extra Trees, and Gradient Boosting), each with accuracy, precision, recall, and F1 measured on a held-out synthetic test set.
- The displayed ML scores are based on synthetic data and are not guarantees of performance in a real home. The demo prediction is illustrative and does not run inference against your sensors.
- Installable PWA: on Android use the browser's **Install app** action; on iPhone/iPad use Safari's **Share → Add to Home Screen**. The app shell and demo metrics are cached for offline access; live API/MQTT data still requires a network connection.

## GitHub Pages

The workflow at `../.github/workflows/deploy-pages.yml` builds and publishes this frontend only. Its demo mode works without a backend; live login, API data, and MQTT require the backend to be hosted separately with the deployed site added to its allowed browser origins.

The same dashboard can also be installed as an Android native app through the sibling `../mobile_app/` Flutter project. Build an APK there with `flutter build apk --release` after setting the API URL for a backend reachable from the phone.
- Supported actuator commands sent through `POST /api/commands`; role restrictions and API/network failures are shown in the interface.
- Sensor values are only displayed when returned by the API; missing readings and unavailable energy telemetry are explicitly identified.
