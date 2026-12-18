import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  BellRing,
  Box,
  ChartNoAxesColumnIncreasing,
  ChevronDown,
  CircleHelp,
  Clock3,
  Download,
  DoorOpen,
  Droplets,
  Fan,
  House,
  LayoutDashboard,
  Lightbulb,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  Thermometer,
  Wifi,
  WifiOff,
  Wind,
  X,
  Zap,
} from "lucide-react";
import FloorPlan from "./FloorPlan";
import { apiRequest } from "./api";
import "./styles.css";

const HouseScene3D = lazy(() => import("./HouseScene3D"));

const ROOMS = [
  { id: "salon", label: "Salon" },
  { id: "cuisine", label: "Cuisine" },
  { id: "salleDeBain", label: "Salle de bain" },
  { id: "entree", label: "Entrée" },
];

const SENSORS = [
  { id: "temperature", label: "Température", unit: "°C", Icon: Thermometer, tint: "amber" },
  { id: "humidity", label: "Humidité", unit: "%", Icon: Droplets, tint: "blue" },
  { id: "light", label: "Luminosité", unit: "lux", Icon: Sun, tint: "gold" },
  { id: "presence", label: "Présence", unit: "", Icon: Activity, tint: "green" },
  { id: "gas", label: "Qualité de l’air", unit: "", Icon: Wind, tint: "mint" },
  { id: "distance", label: "Distance", unit: "cm", Icon: Activity, tint: "violet" },
  { id: "door_open", label: "Porte", unit: "", Icon: DoorOpen, tint: "slate" },
];

const DEVICES = [
  { id: "led", label: "Éclairage", Icon: Lightbulb, kind: "toggle" },
  { id: "fan", label: "Ventilation", Icon: Fan, kind: "toggle" },
  { id: "door", label: "Porte d’entrée", Icon: DoorOpen, kind: "door" },
  { id: "buzzer", label: "Alarme sonore", Icon: BellRing, kind: "toggle" },
  { id: "mode", label: "Mode maison", Icon: House, kind: "mode" },
];

const MODEL_NAMES = {
  random_forest: "Random Forest",
  logistic_regression: "Régression logistique",
  extra_trees: "Extra Trees",
  gradient_boosting: "Gradient Boosting",
};

const NAV_SECTION_IDS = ["overview", "climate", "devices", "energy"];

function isOn(value) {
  return value === true || value === "on" || value === "open";
}

function formatValue(value, unit = "") {
  if (value === null || value === undefined || value === "") return "—";
  if (unit === "bool") return Number(value) ? "Détectée" : "Aucune";
  if (unit === "" && typeof value === "boolean") return value ? "Oui" : "Non";
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value);
  const text = Number.isInteger(number) ? String(number) : number.toFixed(1);
  if (unit) return `${text} ${unit}`;
  if (typeof value === "number" && (value === 0 || value === 1)) {
    return value ? "Détectée" : "Aucune";
  }
  return text;
}

function formatTime(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : new Intl.DateTimeFormat("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
}

function makeDemoSnapshot(previousState, now = new Date()) {
      const phase = now.getTime() / 1000;
      const state = previousState || {
        mode: "auto",
        actuators: { led: "on", fan: "off", door: "closed", buzzer: "off" },
      };
      const presence = Math.sin(phase / 19) > -0.25 ? 1 : 0;
      const measurements = {
        temperature: { value: Number((22.1 + Math.sin(phase / 43) * 0.6).toFixed(1)), unit: "°C" },
        humidity: { value: Math.round(46 + Math.sin(phase / 31) * 4), unit: "%" },
        light: { value: Math.round(360 + Math.sin(phase / 17) * 90), unit: "lux" },
        presence: { value: presence, unit: "bool" },
        gas: { value: Math.round(38 + Math.sin(phase / 27) * 3), unit: "" },
        distance: { value: Math.round(118 + Math.sin(phase / 13) * 12), unit: "cm" },
        door_open: { value: state.actuators?.door === "open" ? 1 : 0, unit: "bool" },
      };
      Object.values(measurements).forEach((reading) => {
        reading.timestamp = now.toISOString();
      });
      return {
        device: { name: "Maison de démonstration", online: false, state },
        measurements,
      };
}

function makeDemoPrediction(modelId, now = new Date()) {
      const modelScores = {
        logistic_regression: 0.64,
        random_forest: 0.76,
        extra_trees: 0.72,
        gradient_boosting: 0.74,
      };
      const probability = Math.max(
        0.1,
        Math.min(0.95, (modelScores[modelId] || 0.7) + Math.sin(now.getTime() / 30000) * 0.035),
      );
      return {
        available: true,
        probability,
        label: probability >= 0.5 ? 1 : 0,
        horizon_min: 15,
        model_version: `${modelId} · démo`,
        simulated: true,
      };
}

function App() {
  const [session, setSession] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("smart-home-session") || "null");
    } catch {
      return null;
    }
  });
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [busy, setBusy] = useState(false);
  const [latest, setLatest] = useState(null);
  const [prediction, setPrediction] = useState(null);
  const [models, setModels] = useState(null);
  const [selected, setSelected] = useState("led");
  const [selectedRoom, setSelectedRoom] = useState("salon");
  const [sceneView, setSceneView] = useState("3d");
  const [roomFocusSignal, setRoomFocusSignal] = useState(0);
  const [commandBusy, setCommandBusy] = useState("");
  const [sceneActuatorOverrides, setSceneActuatorOverrides] = useState({});
  const [notice, setNotice] = useState(null);
  const [apiError, setApiError] = useState("");
  const [updatedAt, setUpdatedAt] = useState(null);
  const [activeSection, setActiveSection] = useState("overview");
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);

  const signOut = useCallback(() => {
    localStorage.removeItem("smart-home-session");
    setSession(null);
    setLatest(null);
    setPrediction(null);
    setModels(null);
    setSceneActuatorOverrides({});
    setBusy(false);
    setApiError("");
  }, []);

  const refresh = useCallback(async (token, initial = false) => {
    if (session?.demo) {
      const now = new Date();
      setLatest((current) => makeDemoSnapshot(current?.device?.state, now));
      setPrediction(makeDemoPrediction(models?.selected || "random_forest", now));
      setApiError("");
      setUpdatedAt(now);
      return;
    }
    try {
      const [measurementResult, predictionResult, modelResult] = await Promise.all([
        apiRequest("/api/measurements/latest", token),
        apiRequest("/api/predictions?limit=1", token),
        apiRequest("/api/predictions/models", token),
      ]);
      setLatest(measurementResult);
      setPrediction(predictionResult?.current ?? null);
      setModels(modelResult);
      setApiError("");
      setUpdatedAt(new Date());
    } catch (error) {
      if (error.status === 401) {
        signOut();
        setLoginError("Votre session a expiré. Veuillez vous reconnecter.");
      } else {
        setApiError(error.message);
      }
    } finally {
      if (initial) setBusy(false);
    }
  }, [models?.selected, session?.demo, signOut]);

  useEffect(() => {
    if (!session) return undefined;
    if (session.demo) {
      refresh(null);
      const timer = window.setInterval(() => refresh(null), 5000);
      return () => window.clearInterval(timer);
    }
    if (!session.token) return undefined;
    setBusy(true);
    refresh(session.token, true);
    const timer = window.setInterval(() => refresh(session.token), 10000);
    return () => window.clearInterval(timer);
  }, [session, refresh]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(null), 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const updateActiveSection = () => {
      const section = window.location.hash.slice(1);
      setActiveSection(NAV_SECTION_IDS.includes(section) ? section : "overview");
    };
    updateActiveSection();
    window.addEventListener("hashchange", updateActiveSection);
    return () => {
      window.removeEventListener("hashchange", updateActiveSection);
    };
  }, []);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
    setIsInstalled(standalone);

    const onBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    const onAppInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
      setNotice({ type: "success", text: "Maison est installée sur cet appareil." });
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);

    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
        .catch((error) => console.error("Impossible d’enregistrer le mode hors ligne :", error));
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  const measurements = latest?.measurements || {};
  const device = latest?.device || {};
  const deviceState = device.state || {};
  const actuators = deviceState.actuators || {};
  useEffect(() => {
    setSceneActuatorOverrides((current) => {
      let next = current;
      Object.entries(current).forEach(([actuator, value]) => {
        if (isOn(actuators[actuator]) === value) {
          if (next === current) next = { ...current };
          delete next[actuator];
        }
      });
      return next;
    });
  }, [actuators.led, actuators.fan, actuators.door, actuators.buzzer]);
  useEffect(() => {
    if (!Object.keys(sceneActuatorOverrides).length) return undefined;
    const timer = window.setTimeout(() => setSceneActuatorOverrides({}), 8500);
    return () => window.clearTimeout(timer);
  }, [sceneActuatorOverrides]);
  const allowedActuators = useMemo(
    () =>
      session?.role === "admin" || session?.role === "resident"
        ? new Set(DEVICES.map((item) => item.id))
        : new Set(["led"]),
    [session?.role],
  );
  const temperature = measurements.temperature?.value;
  const parsedTemperature = temperature == null ? null : Number(temperature);
  const temperatureValue =
    parsedTemperature != null && Number.isFinite(parsedTemperature)
      ? parsedTemperature
      : null;
  const predictionAvailable = prediction?.available === true;

  function focusRoom(roomId) {
    setSelectedRoom(roomId);
    setRoomFocusSignal((value) => value + 1);
  }

  async function handleLogin(event) {
    event.preventDefault();
    setLoginError("");
    setBusy(true);
    try {
      const data = await apiRequest("/api/auth/login", null, {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      const nextSession = { token: data.token, role: data.role, username };
      localStorage.setItem("smart-home-session", JSON.stringify(nextSession));
      setSession(nextSession);
      setPassword("");
    } catch (error) {
      setLoginError(error.message);
      setBusy(false);
    }
  }

  async function enterDemo() {
    setLoginError("");
    setBusy(true);
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}model_metrics.json`);
      if (!response.ok) {
        throw new Error("Les statistiques ML de démonstration sont introuvables. Préparez les modèles puis réessayez.");
      }
      const data = await response.json();
      const validModels =
        data?.evaluation === "holdout_synthetic_test" &&
        Array.isArray(data.models) &&
        data.models.length === 4 &&
        data.models.every((model) =>
          ["accuracy", "precision", "recall", "f1"].every(
            (metric) => Number.isFinite(model[metric]) && model[metric] >= 0 && model[metric] <= 1,
          ),
        );
      if (!validModels) {
        throw new Error("Le catalogue de démonstration doit contenir les métriques valides des quatre modèles ML.");
      }
      const now = new Date();
      setModels({ selected: "random_forest", models: data.models });
      setLatest(makeDemoSnapshot(undefined, now));
      setPrediction(makeDemoPrediction("random_forest", now));
      setApiError("");
      setUpdatedAt(now);
      setSession({ role: "resident", username: "Démo", demo: true });
    } catch (error) {
      setLoginError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendCommand(actuator, value) {
    setSelected(actuator);
    setCommandBusy(actuator);
    const sceneActuator = ["led", "fan", "door", "buzzer"].includes(actuator);
    if (sceneActuator) {
      setSceneActuatorOverrides((current) => ({
        ...current,
        [actuator]: actuator === "door" ? value === "open" : value === "on",
      }));
    }
    try {
      if (session.demo) {
        setLatest((current) => {
          const currentState = current?.device?.state || {};
          const nextState = {
            ...currentState,
            actuators: { ...(currentState.actuators || {}) },
          };
          if (actuator === "mode") {
            nextState.mode = value;
          } else {
            nextState.actuators[actuator] = value;
          }
          return makeDemoSnapshot(nextState);
        });
        setNotice({
          type: "success",
          text: `Action simulée · aucune commande MQTT envoyée (${actuator} : ${value}).`,
        });
        return true;
      }
      const result = await apiRequest("/api/commands", session.token, {
        method: "POST",
        body: JSON.stringify({ actuator, value }),
      });
      setNotice({
        type: "success",
        text: `Commande envoyée · ${result.status || "en attente"}`,
      });
      refresh(session.token);
      return true;
    } catch (error) {
      if (sceneActuator) {
        setSceneActuatorOverrides((current) => {
          const next = { ...current };
          delete next[actuator];
          return next;
        });
      }
      if (error.status === 401) {
        signOut();
        setLoginError("Votre session a expiré. Veuillez vous reconnecter.");
      }
      setNotice({ type: "error", text: error.message });
      return false;
    } finally {
      setCommandBusy("");
    }
  }

  async function selectModel(model_id) {
    setModels((value) => ({ ...value, selected: model_id }));
    if (session.demo) {
      setPrediction(makeDemoPrediction(model_id));
      setNotice({ type: "success", text: "Modèle sélectionné · prédiction illustrative du mode démo." });
      return;
    }
    try {
      const result = await apiRequest("/api/predictions/models", session.token, {
        method: "PUT",
        body: JSON.stringify({ model_id }),
      });
      setModels((value) => ({ ...value, selected: result.selected }));
      setNotice({ type: "success", text: "Modèle de prédiction mis à jour." });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
      refresh(session.token);
    }
  }

  async function handleInstall() {
    if (!installPrompt) {
      const isAppleMobile = /iPhone|iPad|iPod/i.test(window.navigator.userAgent);
      const instructions = isAppleMobile
        ? "Dans Safari, touchez Partager puis « Sur l’écran d’accueil »."
        : "Dans Chrome ou Edge, ouvrez le menu du navigateur puis choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ».";
      setNotice({ type: "success", text: instructions });
      return;
    }
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setNotice({ type: "success", text: "Installation lancée." });
      }
      setInstallPrompt(null);
    } catch (error) {
      setNotice({ type: "error", text: `Installation impossible : ${error.message}` });
    }
  }

  if (!session) {
    return (
      <main className="login-page">
        <div className="login-art" aria-hidden="true">
          <div className="login-orbit orbit-a" />
          <div className="login-orbit orbit-b" />
          <div className="login-mini-house">
            <div className="mini-roof" />
            <div className="mini-wall">
              <i />
              <i />
              <b />
            </div>
          </div>
        </div>
        <section className="login-card glass-card">
          <Brand />
          <p className="eyebrow">MAISON CONNECTÉE</p>
          <h1>Votre maison.<br />À votre façon.</h1>
          <p className="login-description">
            Retrouvez vos appareils, vos capteurs et votre confort au même endroit.
          </p>
          <form onSubmit={handleLogin} className="login-form">
            <label htmlFor="username">Identifiant</label>
            <input
              id="username"
              name="username"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
            />
            <label htmlFor="password">Mot de passe</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            {loginError && <p className="form-error" role="alert">{loginError}</p>}
            <button className="primary-button login-submit" disabled={busy}>
              {busy ? "Connexion…" : <>Continuer <span>→</span></>}
            </button>
          </form>
          <div className="login-divider"><span>ou explorer sans connexion</span></div>
          <button type="button" className="demo-button" onClick={enterDemo} disabled={busy}>
            {busy ? "Préparation…" : <>Lancer la démonstration <span>→</span></>}
          </button>
          <p className="demo-caption">Sans ESP32, broker MQTT ni compte · mesures simulées</p>
          <p className="login-foot"><ShieldCheck size={14} /> Connexion sécurisée · API Smart Home</p>
        </section>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <aside className="dock" aria-label="Navigation principale">
        <a className="dock-brand" href="#overview" aria-label="maison.">
          <BrandMark />
        </a>
        <nav className="dock-nav">
          <DockLink href="#overview" label="Maison" active={activeSection === "overview"} onClick={() => setActiveSection("overview")}><House /></DockLink>
          <DockLink href="#climate" label="Climat" active={activeSection === "climate"} onClick={() => setActiveSection("climate")}><Thermometer /></DockLink>
          <DockLink href="#devices" label="Appareils" active={activeSection === "devices"} onClick={() => setActiveSection("devices")}><LayoutDashboard /></DockLink>
          <DockLink href="#energy" label="Énergie" active={activeSection === "energy"} onClick={() => setActiveSection("energy")}><ChartNoAxesColumnIncreasing /></DockLink>
        </nav>
        <div className="dock-bottom">
          <button className="dock-icon" title="Aide" aria-label="Aide"><CircleHelp /></button>
          <button className="dock-profile" onClick={signOut} title="Se déconnecter" aria-label="Se déconnecter">
            {(session.username || "U").slice(0, 1).toUpperCase()}
          </button>
        </div>
      </aside>

      <main className="dashboard" id="overview">
        <header className="topbar">
          <div className="topbar-brand"><Brand /></div>
          <div className="topbar-spacer" />
          <div className={`connection-pill ${session.demo ? "demo" : device.online ? "online" : "offline"}`}>
            {session.demo ? <Sparkles size={15} /> : device.online ? <Wifi size={15} /> : <WifiOff size={15} />}
            <span>{session.demo ? "Démo · sans ESP32" : device.online ? "Maison connectée" : "En attente de l’ESP32"}</span>
          </div>
          <span className="topbar-divider" />
          <div className="last-update">
            <Clock3 size={14} />
            <span>{updatedAt ? `Mis à jour à ${formatTime(updatedAt.toISOString())}` : "Synchronisation…"}</span>
          </div>
          <button className="icon-button refresh-button" onClick={() => refresh(session.token)} title="Actualiser" aria-label="Actualiser">
            <RefreshCw size={17} />
          </button>
          {!isInstalled && (
            <button
              className="icon-button install-button"
              onClick={handleInstall}
              title={installPrompt ? "Installer l’application" : "Conseils pour installer sur mobile"}
              aria-label="Installer Maison sur mobile"
            >
              <Download size={16} />
            </button>
          )}
          <button className="profile-button" onClick={signOut} title="Se déconnecter" aria-label="Se déconnecter">
            {(session.username || "U").slice(0, 1).toUpperCase()}
          </button>
        </header>

        <section className="welcome-row">
          <div>
            <p className="eyebrow">VOTRE ESPACE DE VIE</p>
            <h1>Bonjour, {session.username} <span className="welcome-spark">✳</span></h1>
            <p className="welcome-sub">Tout ce qui compte, chez vous.</p>
          </div>
          <div className="welcome-actions">
            <span className="privacy-chip">
              {session.demo ? <Sparkles size={14} /> : <ShieldCheck size={14} />}
              {session.demo ? "Données simulées" : "Privé et sécurisé"}
            </span>
          </div>
        </section>

        {apiError && (
          <div className="api-warning" role="status">
            <WifiOff size={17} />
            <p>{apiError}</p>
            <button onClick={() => refresh(session.token)}>Réessayer</button>
          </div>
        )}

        <div className="dashboard-grid">
          <div className="main-column">
            <section className="house-card glass-card">
              <div className="house-card-header">
                <div className="house-heading">
                  <span className="house-heading-icon"><House size={18} /></span>
                  <div>
                    <p className="eyebrow">MAISON CONNECTÉE</p>
                    <h2>Votre maison</h2>
                  </div>
                </div>
                <div className="house-tools">
                  <div className="scene-view-toggle" role="tablist" aria-label="Vue de la maison">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={sceneView === "3d"}
                      className={sceneView === "3d" ? "selected" : ""}
                      onClick={() => setSceneView("3d")}
                    >
                      <Box size={14} /> 3D
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={sceneView === "plan"}
                      className={sceneView === "plan" ? "selected" : ""}
                      onClick={() => setSceneView("plan")}
                    >
                      <LayoutDashboard size={14} /> Plan
                    </button>
                  </div>
                </div>
              </div>

              <div className="scene-viewport">
                {sceneView === "3d" ? (
                  <div className="scene-3d-panel" role="tabpanel" aria-label="Vue 3D de la maison">
                    <Suspense fallback={<div className="scene-3d-loading" role="status">Chargement du rendu 3D…</div>}>
                      <HouseScene3D
                        deviceState={deviceState}
                        optimisticActuators={sceneActuatorOverrides}
                        onShowPlan={() => setSceneView("plan")}
                      />
                    </Suspense>
                    <div className="scene-3d-vignette" aria-hidden="true" />
                    <div className="scene-3d-sensors" aria-label="Dernières mesures">
                      <span>
                        <Thermometer size={14} />
                        <strong>{temperatureValue == null ? "—" : temperatureValue.toFixed(1)}°</strong>
                      </span>
                      <span>
                        <Droplets size={14} />
                        <strong>{formatValue(measurements.humidity?.value, measurements.humidity?.unit || "%")}</strong>
                      </span>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="room-segments" role="tablist" aria-label="Pièces de la maison">
                      {ROOMS.map((room) => (
                        <button
                          key={room.id}
                          role="tab"
                          aria-selected={selectedRoom === room.id}
                          className={selectedRoom === room.id ? "selected" : ""}
                          onClick={() => focusRoom(room.id)}
                        >
                          {room.label}
                        </button>
                      ))}
                    </div>
                    <FloorPlan
                      measurements={measurements}
                      deviceState={deviceState}
                      selected={selected}
                      onSelect={setSelected}
                      room={selectedRoom}
                      onRoomSelect={focusRoom}
                      focusRequest={roomFocusSignal}
                      allowedActuators={allowedActuators}
                      optimisticActuators={sceneActuatorOverrides}
                      onCommand={sendCommand}
                    />
                  </>
                )}
              </div>

              <div className="house-card-footer">
                {sceneView === "3d" ? (
                  <>
                    <span><span className="legend-dot active-dot" /> Modèle 3D</span>
                    <span><span className="legend-dot select-dot" /> Intérieur aménagé</span>
                    <span className="model-note">Maquette orbitale ou visite à la première personne</span>
                  </>
                ) : (
                  <>
                    <span><span className="legend-dot active-dot" /> Actif</span>
                    <span><span className="legend-dot select-dot" /> Sélectionnez un appareil</span>
                    <span className="model-note">Cliquez une pièce pour la centrer</span>
                  </>
                )}
              </div>
            </section>

            <section className="sensor-section" id="climate">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">ENVIRONNEMENT INTÉRIEUR</p>
                  <h2>Un coup d’œil sur la maison</h2>
                </div>
                <span className="section-caption">Mesures des capteurs</span>
              </div>
              <div className="sensor-grid">
                {SENSORS.map(({ id, label, unit, Icon, tint }) => {
                  const reading = measurements[id];
                  const value = reading
                    ? formatValue(reading.value, reading.unit || unit)
                    : "—";
                  return (
                    <article className="sensor-card glass-card" key={id}>
                      <span className={`sensor-icon ${tint}`}><Icon size={17} strokeWidth={1.7} /></span>
                      <div className="sensor-copy">
                        <span>{label}</span>
                        <strong>{value}</strong>
                      </div>
                      <span className="sensor-time">
                        {session.demo ? "SIMULÉ" : reading ? formatTime(reading.timestamp) || "API" : "En attente"}
                      </span>
                    </article>
                  );
                })}
              </div>
            </section>

            <section className="energy-card glass-card" id="energy">
              <div className="energy-heading">
                <div className="energy-title">
                  <span className="energy-icon"><Zap size={17} /></span>
                  <div>
                    <p className="eyebrow">ÉNERGIE</p>
                    <h2>Suivi énergétique</h2>
                  </div>
                </div>
                <span className="unavailable-pill">En attente d’un compteur</span>
              </div>
              <div className="energy-empty">
                <div className="empty-chart" aria-label="Graphique en attente de mesures énergétiques">
                  <div /><div /><div />
                  <span className="empty-baseline" />
                  <span className="empty-bars">
                    {[0, 1, 2, 3, 4, 5, 6].map((bar) => <i key={bar} />)}
                  </span>
                </div>
                <div>
                  <strong>Aucune donnée énergétique disponible</strong>
                  <p>L’API ne reçoit pas encore de mesures de production ou de consommation électrique.</p>
                </div>
              </div>
            </section>
          </div>

          <aside className="widget-column">
            <section className="climate-card glass-card">
              <div className="widget-heading">
                <div>
                  <p className="eyebrow">CONFORT</p>
                  <h2>Température</h2>
                </div>
                <span className="climate-status"><span /> {session.demo ? "Simulation" : device.online ? "En direct" : "Hors ligne"}</span>
              </div>
              <div className="climate-body">
                <div className="climate-dial" style={{ "--dial-fill": temperatureValue == null ? "0deg" : `${Math.max(0, Math.min(1, (temperatureValue - 10) / 30)) * 300}deg` }}>
                  <div className="dial-inner">
                    <Thermometer size={18} strokeWidth={1.5} />
                    <strong>{temperatureValue == null ? "—" : temperatureValue.toFixed(1)}<small>{temperatureValue == null ? "" : "°"}</small></strong>
                    <span>Température</span>
                  </div>
                </div>
                <div className="climate-meta">
                  <span>Humidité</span>
                  <strong>{formatValue(measurements.humidity?.value, measurements.humidity?.unit || "%")}</strong>
                  <span>Luminosité</span>
                  <strong>{formatValue(measurements.light?.value, measurements.light?.unit || "lux")}</strong>
                </div>
              </div>
              <p className="climate-footnote">Lecture du capteur · aucun thermostat commandable configuré</p>
            </section>

            <section className="devices-card glass-card" id="devices">
              <div className="widget-heading">
                <div>
                  <p className="eyebrow">À PORTÉE DE MAIN</p>
                  <h2>Appareils</h2>
                </div>
                <span className="device-count">{DEVICES.length}</span>
              </div>
              <div className="device-list">
                {DEVICES.map((item) => {
                  const state = item.id === "mode" ? deviceState.mode : actuators[item.id];
                  const active = item.id === "mode" ? state === "auto" : isOn(state);
                  const allowed = allowedActuators.has(item.id);
                  const waiting = commandBusy === item.id;
                  const doorAlreadyOpen = item.id === "door" && active;
                  const Icon = item.Icon;
                  return (
                    <div className={`device-row ${selected === item.id ? "selected" : ""}`} key={item.id}>
                      <button
                        className={`device-symbol ${active ? "active" : ""}`}
                        onClick={() => setSelected(item.id)}
                        aria-label={`Sélectionner ${item.label}`}
                      >
                        <Icon size={17} strokeWidth={1.65} />
                      </button>
                      <button className="device-description" onClick={() => setSelected(item.id)}>
                        <strong>{item.label}</strong>
                        <span>
                          {item.id === "mode"
                            ? state === "manual" ? "Manuel" : "Automatique"
                            : item.kind === "door"
                              ? state == null ? "État non remonté" : active ? "Ouverte" : "Fermée"
                            : state === "open" ? "Ouverte"
                              : state === "on" || state === true ? "Activé"
                                : state === "off" || state === false ? "Désactivé"
                                  : "État non remonté"}
                        </span>
                      </button>
                      {item.kind === "mode" ? (
                        <select
                          className="mode-control"
                          aria-label="Mode maison"
                          value={state || "auto"}
                          disabled={!allowed || waiting}
                          onChange={(event) => sendCommand("mode", event.target.value)}
                        >
                          <option value="auto">Auto</option>
                          <option value="manual">Manuel</option>
                        </select>
                      ) : (
                        <button
                          role="switch"
                          aria-checked={active}
                          className={`ios-toggle ${active ? "on" : ""}`}
                          disabled={!allowed || waiting || doorAlreadyOpen}
                          aria-label={
                            item.kind === "door"
                              ? doorAlreadyOpen ? "Porte déjà ouverte" : "Ouvrir la porte"
                              : `${active ? "Désactiver" : "Activer"} ${item.label}`
                          }
                          title={doorAlreadyOpen ? "L’API actuelle ne permet pas de fermer la porte" : undefined}
                          onClick={() =>
                            sendCommand(
                              item.id,
                              item.kind === "door" ? "open" : active ? "off" : "on",
                            )
                          }
                        >
                          <span />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="device-note"><ShieldCheck size={13} /> {session.demo ? "Commandes locales simulées · aucun MQTT." : "Les commandes respectent les droits du compte."}</p>
            </section>

            <section className="prediction-card glass-card">
              <div className="widget-heading">
                <div>
                  <p className="eyebrow">INTELLIGENCE MAISON</p>
                  <h2>Prédiction</h2>
                </div>
                <span className={`prediction-orb ${predictionAvailable ? "ready" : ""}`}><Sparkles size={16} /></span>
              </div>
              {predictionAvailable ? (
                <div className="prediction-result">
                  <strong>{Math.round(Number(prediction.probability) * 100)}<small>%</small></strong>
                  <div>
                    <b>{prediction.label ? "Présence attendue" : "Aucune présence prévue"}</b>
                    <span>Dans {prediction.horizon_min ?? "—"} min · {prediction.model_version || "modèle IA"}</span>
                  </div>
                </div>
              ) : (
                <p className="prediction-empty">
                  {prediction?.reason || "En attente des mesures nécessaires."}
                </p>
              )}
              {session.demo && <p className="demo-prediction-note">Illustration simulée, pas une prédiction de votre maison.</p>}
              <label className="model-label" htmlFor="model-select">Modèle de prédiction</label>
              <div className="select-wrap">
                <select
                  id="model-select"
                  className="model-select"
                  value={models?.selected || ""}
                  disabled={!models?.models?.length}
                  onChange={(event) => selectModel(event.target.value)}
                >
                  {models?.models?.length
                    ? models.models.map((model) => (
                        <option key={model.id} value={model.id}>
                          {model.name || MODEL_NAMES[model.id] || model.id}
                        </option>
                      ))
                    : <option value="">Indisponible</option>}
                </select>
                <ChevronDown size={15} />
              </div>
              <div className="ml-comparison-heading">
                <strong>Comparer les 4 modèles</strong>
                <span>F1 · test synthétique</span>
              </div>
              <div className="ml-model-grid">
                {(models?.models || []).map((model) => (
                  <button
                    type="button"
                    key={model.id}
                    className={`ml-model-card ${models?.selected === model.id ? "selected" : ""}`}
                    onClick={() => selectModel(model.id)}
                    aria-pressed={models?.selected === model.id}
                  >
                    <span className="ml-model-name">{model.name || MODEL_NAMES[model.id] || model.id}</span>
                    <strong>{`${(model.f1 * 100).toFixed(1)}%`}</strong>
                    <span className="ml-model-f1">F1-score</span>
                    <span className="ml-metric"><span>Précision</span><b>{(model.precision * 100).toFixed(1)}%</b></span>
                    <span className="ml-metric"><span>Rappel</span><b>{(model.recall * 100).toFixed(1)}%</b></span>
                    <span className="ml-metric"><span>Exactitude</span><b>{(model.accuracy * 100).toFixed(1)}%</b></span>
                  </button>
                ))}
              </div>
              {models?.models?.length > 0 && (
                <p className="ml-evaluation-note">
                  {models.models[0].test_samples.toLocaleString("fr-FR")} exemples de test synthétiques · ces scores ne mesurent pas les performances sur votre maison.
                </p>
              )}
            </section>
          </aside>
        </div>

        <footer className="dashboard-footer">
          <span>maison. <b>·</b> {session.demo ? "Données simulées localement" : "Données issues de votre installation"}</span>
          <span>Actualisation automatique toutes les {session.demo ? "5" : "10"} secondes</span>
        </footer>
      </main>

      {notice && (
        <div className={`toast ${notice.type}`} role="status">
          <span>{notice.type === "success" ? "✓" : "!"}</span>
          {notice.text}
          <button onClick={() => setNotice(null)} aria-label="Fermer"><X size={15} /></button>
        </div>
      )}
    </div>
  );
}

function BrandMark() {
  return <span className="brand-mark"><House size={20} strokeWidth={1.7} /></span>;
}

function Brand() {
  return (
    <a className="brand" href="#overview">
      <BrandMark />
      <span>maison<span className="brand-period">.</span></span>
    </a>
  );
}

function DockLink({ href, label, active = false, onClick, children }) {
  return (
    <a
      className={`dock-link ${active ? "active" : ""}`}
      href={href}
      title={label}
      aria-label={label}
      aria-current={active ? "location" : undefined}
      onClick={onClick}
    >
      {React.cloneElement(children, { size: 19, strokeWidth: 1.65 })}
    </a>
  );
}

const root = createRoot(document.getElementById("root"));

if (import.meta.hot) {
  import.meta.hot.dispose(() => root.unmount());
}

root.render(<App />);
