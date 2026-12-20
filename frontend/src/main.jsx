import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  Bath,
  Bed,
  BellRing,
  Box,
  Building2,
  Briefcase,
  Car,
  ChartNoAxesColumnIncreasing,
  ChevronDown,
  CircleHelp,
  Clock3,
  Download,
  DoorOpen,
  Droplets,
  Eye,
  EyeOff,
  Fan,
  House,
  LayoutDashboard,
  Lightbulb,
  Moon,
  RefreshCw,
  Ruler,
  ShieldCheck,
  Sofa,
  Sparkles,
  Sprout,
  Sun,
  Thermometer,
  Utensils,
  UserRound,
  Wifi,
  WifiOff,
  Waves,
  Wind,
  X,
  Zap,
} from "lucide-react";
import FloorPlan from "./FloorPlan";
import HistoryCard from "./HistoryCard";
import BadgesCard from "./BadgesCard";
import ModulesPanel from "./ModulesPanel";
import RoomLightsCard from "./RoomLightsCard";
import { LIGHT_ROOMS, LIGHT_ROOM_ACTUATORS, isRoomLightActuator } from "./lighting";
import { apiRequest } from "./api";
import { getConsumptionPeriod } from "./energy.js";
import { primeDemoAlarmAudio, setDemoAlarmActive, stopDemoAlarmAudio } from "./demoAlarm.js";
import {
  advanceDemoSnapshot,
  applyDemoCommand,
  applyDemoScenario,
  createDemoSnapshot,
  DEMO_PREVIEW_STATE,
  DEMO_SCENARIOS,
  makeDemoPrediction,
} from "./demo";
import { ActivityFeed, EnergyChart, HelpDialog, SceneBar, Sparkline } from "./visuals";
import demoModelMetrics from "../../ml/model_metrics.json";
import demoModelEvaluation from "../../ml/metrics.json";
import confusionMatrix from "../../ml/confusion_test.png";
import "./styles.css";
import "./theme.css";
import "./light-theme.css";

const HouseScene3D = lazy(() => import("./HouseScene3D"));

const ROOMS = [
  { id: "salon", label: "Salon", Icon: Sofa },
  { id: "cuisine", label: "Cuisine", Icon: Utensils },
  { id: "salleDeBain", label: "Salle de bain", Icon: Bath },
  { id: "entree", label: "Entrée", Icon: DoorOpen },
];

const VILLA_ROOMS = [
  { id: "chambre", label: "Chambre", Icon: Bed },
  { id: "bureau", label: "Bureau", Icon: Briefcase },
  { id: "gite", label: "Gîte", Icon: Building2 },
  { id: "garage", label: "Garage", Icon: Car },
  { id: "jardin", label: "Jardin", Icon: Sprout },
];

const AREA_NAV = [
  ...ROOMS,
  ...VILLA_ROOMS,
  { id: "piscine", label: "Piscine", Icon: Waves },
];

const planRoomForArea = (id) => {
  if (id === "overview") return "overview";
  return AREA_NAV.some((area) => area.id === id) ? id : "salon";
};

const SENSORS = [
  { id: "temperature", label: "Température", unit: "°C", Icon: Thermometer, tint: "amber" },
  { id: "humidity", label: "Humidité", unit: "%", Icon: Droplets, tint: "blue" },
  { id: "light", label: "Luminosité", unit: "lux", Icon: Sun, tint: "gold" },
  { id: "presence", label: "Présence", unit: "", Icon: Activity, tint: "green" },
  { id: "gas", label: "Indice de gaz", unit: "/100", Icon: Wind, tint: "mint" },
  { id: "distance", label: "Distance", unit: "cm", Icon: Ruler, tint: "violet" },
  { id: "door_open", label: "Contact porte", unit: "", Icon: DoorOpen, tint: "slate" },
];

const DEVICES = [
  { id: "led", label: "Éclairage", room: "Salon", Icon: Lightbulb, kind: "toggle" },
  { id: "fan", label: "Ventilation", room: "Salon", Icon: Fan, kind: "toggle" },
  { id: "door", label: "Porte d’entrée", room: "Entrée", Icon: DoorOpen, kind: "door" },
  { id: "buzzer", label: "Alarme sonore", room: "Entrée", Icon: BellRing, kind: "toggle" },
  { id: "mode", label: "Mode maison", room: "Automatisation", Icon: House, kind: "mode" },
];

const MODEL_NAMES = {
  random_forest: "Random Forest",
  logistic_regression: "Régression logistique",
  extra_trees: "Extra Trees",
  gradient_boosting: "Gradient Boosting",
};

const NAV_SECTION_IDS = ["overview", "climate", "history", "devices", "energy", "activity", "modules", "badges", ...AREA_NAV.map((area) => area.id)];
const MOBILE_NAV = [
  { id: "overview", label: "Maison", Icon: House },
  { id: "climate", label: "Climat", Icon: Thermometer },
  { id: "history", label: "Historique", Icon: Clock3 },
  { id: "devices", label: "Appareils", Icon: LayoutDashboard },
  { id: "energy", label: "Énergie", Icon: Zap },
  { id: "activity", label: "Activité", Icon: Activity },
  { id: "modules", label: "Modules", Icon: Sparkles },
];
const PREVIEW_MEASUREMENTS = {
  temperature: { value: 23.4, unit: "°C" },
  humidity: { value: 47, unit: "%" },
  light: { value: 320, unit: "lux" },
};

const THEME_STORAGE_KEY = "smart-home-theme";
const THEME_COLORS = { dark: "#111513", light: "#f5f5f7" };

function getInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Storage can be unavailable in private browsing; light remains the fallback.
  }
  return "light";
}

function syncTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.setAttribute("content", THEME_COLORS[theme]);
}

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
  if (typeof value === "number" && (value === 0 || value === 1)) return value ? "Détectée" : "Aucune";
  return text;
}

function formatSensorReading(id, reading, fallbackUnit = "") {
  if (!reading || reading.value === null || reading.value === undefined || reading.value === "") return "—";
  const value = reading.value;
  if (id === "presence" || id === "door_open") {
    const numeric = Number(value);
    if (value === true || numeric === 1) return id === "presence" ? "Détectée" : "Ouverte";
    if (value === false || numeric === 0) return id === "presence" ? "Absente" : "Fermée";
    return String(value);
  }
  if (id === "gas") {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return "—";
    return `${Number.isInteger(numeric) ? numeric : numeric.toFixed(1)} /100`;
  }
  return formatValue(value, reading.unit || fallbackUnit);
}

function energyNumber(value, digits = 2) {
  if (value === null || value === undefined || value === "") return "—";
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(digits) : "—";
}

const ENERGY_PERIODS = [
  { id: "day", label: "Jour", profileLabel: "horaire", averageLabel: "Moyenne horaire" },
  { id: "month", label: "Mois", profileLabel: "quotidien", averageLabel: "Moyenne quotidienne" },
  { id: "year", label: "Année", profileLabel: "mensuel", averageLabel: "Moyenne mensuelle" },
];

function ConsumptionPanel({ consumption, period, onPeriodChange, demo }) {
  const view = getConsumptionPeriod(consumption, period);
  const periodInfo = ENERGY_PERIODS.find((item) => item.id === period) || ENERGY_PERIODS[0];
  const hasProfile = view.points.length > 0;
  const average = hasProfile && view.totalKwh !== null ? view.totalKwh / view.points.length : null;
  const status = !view.available
    ? "INDISPONIBLE"
    : view.simulated ? demo ? "SIMULÉE · DÉMO" : "ESTIMATION API" : "MESURE API";
  const sourceCaption = view.simulated
    ? demo
      ? "Consommation simulée localement · non mesurée."
      : "Estimation de consommation renvoyée par l’API · non mesurée."
    : "Consommation réelle fournie par l’API.";
  const currentLabel = period === "day" ? "Puissance de l’heure" : period === "month" ? "Jours du profil" : "Mois du profil";
  const unavailableTitle = consumption?.available
    ? `Profil ${periodInfo.profileLabel} indisponible`
    : "Consommation électrique indisponible";
  const unavailableText = consumption?.available
    ? "L’API ne fournit pas de profil ou de total exploitable pour cette période. Aucune valeur n’est déduite des capteurs."
    : demo
      ? "Le profil de consommation simulé n’est pas disponible."
      : "Aucun compteur de consommation n’est fourni par l’API. Les valeurs restent indisponibles.";

  return (
    <div className="consumption-estimate">
      <div className="energy-period-control">
        <span className="energy-period-label">Période de consommation</span>
        <div className="energy-period-selector" role="group" aria-label="Période de consommation">
          {ENERGY_PERIODS.map((item) => (
            <button
              type="button"
              key={item.id}
              data-period={item.id}
              className={period === item.id ? "selected" : ""}
              aria-pressed={period === item.id}
              onClick={() => onPeriodChange(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="consumption-heading">
        <div><p className="eyebrow">CONSOMMATION ÉLECTRIQUE</p><h3>Usage de la maison</h3></div>
        <span className={`energy-source-pill ${view.available ? view.simulated ? "estimated" : "measured" : "unavailable"}`}>{status}</span>
      </div>

      {view.available ? (
        <div className="consumption-data">
          <div className="consumption-hero">
            <div><span>Total {periodInfo.label.toLowerCase()} · {view.simulated ? "simulé" : "mesuré"}</span><strong>{energyNumber(view.totalKwh)} <small>kWh</small></strong></div>
            <span className="consumption-hero-icon"><Zap size={23} /></span>
          </div>
          <div className="energy-stats consumption-stats">
            <div><span>{periodInfo.averageLabel}</span><strong>{average === null ? "—" : energyNumber(average)} <small>kWh</small></strong></div>
            <div>
              <span>{currentLabel}</span>
              <strong>{period === "day"
                ? view.currentPowerKw === null ? "—" : <>{energyNumber(view.currentPowerKw)} <small>kW</small></>
                : hasProfile ? `${view.points.length} ${period === "month" ? "jours" : "mois"}` : "—"}</strong>
            </div>
            <div><span>Source</span><strong className="energy-source-value">{view.simulated ? demo ? "DÉMO" : "API ESTIMÉE" : "API"}</strong></div>
          </div>
          {hasProfile ? (
            <EnergyChart
              points={view.points}
              period={period}
              currentIndex={view.currentIndex}
              kind="consumption"
              simulated={view.simulated}
              demo={demo}
            />
          ) : <p className="energy-profile-unavailable">Profil {periodInfo.profileLabel} indisponible · total API uniquement.</p>}
          <p className="energy-caption">{sourceCaption}{!hasProfile ? " Le total est la seule valeur fournie." : ""}</p>
        </div>
      ) : (
        <div className="energy-empty consumption-empty">
          <span className="energy-empty-icon"><Zap size={25} /></span>
          <div><strong>{unavailableTitle}</strong><p>{unavailableText}</p><span className="energy-honesty"><ShieldCheck size={13} /> Aucune consommation inventée.</span></div>
        </div>
      )}
    </div>
  );
}

function formatTime(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(date);
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 6) return "Bonne nuit";
  if (hour < 12) return "Bonjour";
  if (hour < 18) return "Bel après-midi";
  return "Bonsoir";
}

function validDemoMetrics(data) {
  return data?.evaluation === "holdout_synthetic_test"
    && Array.isArray(data.models)
    && data.models.length === 4
    && data.models.every((model) =>
      ["accuracy", "precision", "recall", "f1"].every(
        (metric) => Number.isFinite(model[metric]) && model[metric] >= 0 && model[metric] <= 1,
      ),
    );
}

function App() {
  const [theme, setTheme] = useState(getInitialTheme);
  const [session, setSession] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("smart-home-session") || "null");
    } catch {
      return null;
    }
  });
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [latest, setLatest] = useState(null);
  const latestRef = useRef(null);
  const [prediction, setPrediction] = useState(null);
  const [models, setModels] = useState(null);
  const [history, setHistory] = useState([]);
  const [events, setEvents] = useState([]);
  const [energy, setEnergy] = useState(null);
  const [energyPeriod, setEnergyPeriod] = useState("day");
  const [selected, setSelected] = useState("led");
  const [selectedRoom, setSelectedRoom] = useState("salon");
  const [sceneView, setSceneView] = useState("3d");
  const [roomFocusSignal, setRoomFocusSignal] = useState(0);
  const [sceneFocusSignal, setSceneFocusSignal] = useState(0);
  const [sceneFocusArea, setSceneFocusArea] = useState("overview");
  const [commandBusy, setCommandBusy] = useState("");
  const commandBusyRef = useRef("");
  const updateCommandBusy = (value) => {
    commandBusyRef.current = value;
    setCommandBusy(value);
  };
  const [sceneActuatorOverrides, setSceneActuatorOverrides] = useState({});
  const [modePreview, setModePreview] = useState(null);
  const [activeScene, setActiveScene] = useState("");
  const [notice, setNotice] = useState(null);
  const [apiError, setApiError] = useState("");
  const [updatedAt, setUpdatedAt] = useState(null);
  const [activeSection, setActiveSection] = useState("overview");
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const commandTimersRef = useRef(new Set());
  const sessionRef = useRef(session);
  sessionRef.current = session;

  useEffect(() => {
    syncTheme(theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    syncTheme(nextTheme);
    setTheme(nextTheme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Keep the visual toggle usable when storage is blocked.
    }
  }, [theme]);

  const commitSnapshot = useCallback((snapshot) => {
    latestRef.current = snapshot;
    setLatest(snapshot);
    if (snapshot?.history) setHistory(snapshot.history.temperature || []);
    if (snapshot?.events) setEvents(snapshot.events);
    setEnergy(snapshot?.energy || null);
    setUpdatedAt(new Date());
  }, []);

  const signOut = useCallback(() => {
    sessionRef.current = null;
    localStorage.removeItem("smart-home-session");
    commandTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    commandTimersRef.current.clear();
    setSession(null);
    latestRef.current = null;
    setLatest(null);
    setPrediction(null);
    setModels(null);
    setHistory([]);
    setEvents([]);
    setEnergy(null);
    setSceneActuatorOverrides({});
    setModePreview(null);
    setActiveScene("");
    commandBusyRef.current = "";
    setCommandBusy("");
    setBusy(false);
    setBusyAction("");
    setApiError("");
    setHelpOpen(false);
  }, []);

  const applyProfile = useCallback((profile) => {
    if (!profile || sessionRef.current?.demo) return;
    setSession((current) => {
      if (!current || current.demo || !current.token) return current;
      const next = { ...current, username: profile.username, role: profile.role, features: profile.features || {} };
      if (next.username === current.username && next.role === current.role
        && JSON.stringify(next.features) === JSON.stringify(current.features || {})) return current;
      try { localStorage.setItem("smart-home-session", JSON.stringify(next)); } catch { /* session remains in memory */ }
      return next;
    });
  }, []);

  const refresh = useCallback(async (token, initial = false) => {
    if (!sessionRef.current) {
      if (initial) setBusy(false);
      return;
    }
    const requestSession = sessionRef.current;
    if (session?.demo) {
      const now = new Date();
      const next = advanceDemoSnapshot(latestRef.current, now);
      commitSnapshot(next);
      setPrediction(makeDemoPrediction(models?.selected || "random_forest", next));
      setApiError("");
      return;
    }
    try {
      const [measurementResult, predictionResult, modelResult, historyResult, eventResult] = await Promise.all([
        apiRequest("/api/measurements/latest", token),
        apiRequest("/api/predictions?limit=1", token),
        apiRequest("/api/predictions/models", token),
        apiRequest("/api/measurements/history?sensor=temperature", token).catch(() => ({ points: [] })),
        apiRequest("/api/events?limit=8", token).catch(() => []),
      ]);
      if (sessionRef.current !== requestSession) return;
      latestRef.current = measurementResult;
      setLatest(measurementResult);
      setPrediction(predictionResult?.current ?? null);
      setModels(modelResult);
      setHistory(historyResult?.points || []);
      setEvents(eventResult || []);
      setEnergy(measurementResult?.energy || null);
      setApiError("");
      setUpdatedAt(new Date());
    } catch (error) {
      if (sessionRef.current !== requestSession) return;
      if (error.status === 401) {
        signOut();
        setLoginError("Votre session a expiré. Veuillez vous reconnecter.");
      } else {
        setApiError(error.message);
      }
    } finally {
      if (initial) setBusy(false);
    }
  }, [models?.selected, session?.demo, signOut, commitSnapshot]);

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
    const timer = window.setTimeout(() => setNotice(null), 4800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const navigateTo = useCallback((destination, updateHash = true) => {
    const requested = destination || window.location.hash.slice(1) || "overview";
    const id = NAV_SECTION_IDS.includes(requested) ? requested : "overview";
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setActiveSection(id);
    if (id === "overview" || AREA_NAV.some((area) => area.id === id)) {
      setSceneView("3d");
      setSelectedRoom(planRoomForArea(id));
      setRoomFocusSignal((value) => value + 1);
      setSceneFocusArea(id);
      setSceneFocusSignal((value) => value + 1);
      document.getElementById("house-view")?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    } else {
      document.getElementById(id)?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    }
    if (updateHash && window.location.hash !== `#${id}`) {
      window.history.pushState(null, "", `#${id}`);
    }
  }, []);

  useEffect(() => {
    const onLocation = () => navigateTo(window.location.hash.slice(1) || "overview", false);
    onLocation();
    window.addEventListener("hashchange", onLocation);
    window.addEventListener("popstate", onLocation);
    return () => {
      window.removeEventListener("hashchange", onLocation);
      window.removeEventListener("popstate", onLocation);
    };
  }, [navigateTo, session]);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches
      || window.navigator.standalone === true;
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
      commandTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  const measurements = latest?.measurements || {};
  // Only the demo snapshot creates a local consumption profile. In connected
  // mode this is exclusively an optional value returned by the API.
  const consumptionSource = session?.demo
    ? latest?.consumption || energy?.consumption || null
    : energy?.consumption || latest?.consumption || null;
  const hasEnergyData = Boolean(energy?.available || consumptionSource?.available);
  const energyIsSimulated = session?.demo || energy?.simulated === true || consumptionSource?.simulated === true;
  const energyBadge = session?.demo
    ? energy?.available ? "ESTIMÉ · DÉMO" : consumptionSource?.available ? "CONSOMMATION · DÉMO" : "INDISPONIBLE"
    : hasEnergyData ? energyIsSimulated ? "ESTIMATION API" : "MESURE API" : "INDISPONIBLE";
  const device = latest?.device || {};
  const deviceState = device.state || {};
  const actualActuators = deviceState.actuators || {};
  const actuators = { ...actualActuators };
  Object.entries(sceneActuatorOverrides).forEach(([actuator, value]) => {
    actuators[actuator] = actuator === "door"
      ? value ? "open" : "closed"
      : value ? "on" : "off";
  });
  if (sceneActuatorOverrides.led !== undefined) actuators.light_salon = actuators.led;
  if (sceneActuatorOverrides.light_salon !== undefined) actuators.led = actuators.light_salon;
  const displayMode = modePreview ?? deviceState.mode;
  const sceneDeviceState = { ...deviceState, mode: displayMode, actuators };

  useEffect(() => {
    const syncDemoAlarm = () => {
      setDemoAlarmActive(!document.hidden && Boolean(session?.demo) && isOn(actualActuators.buzzer));
    };
    syncDemoAlarm();
    document.addEventListener("visibilitychange", syncDemoAlarm);
    return () => {
      document.removeEventListener("visibilitychange", syncDemoAlarm);
      stopDemoAlarmAudio();
    };
  }, [session?.demo, actualActuators.buzzer]);

  useEffect(() => {
    setSceneActuatorOverrides((current) => {
      let next = current;
      Object.entries(current).forEach(([actuator, value]) => {
        if (actualActuators[actuator] !== undefined && isOn(actualActuators[actuator]) === value) {
          if (next === current) next = { ...current };
          delete next[actuator];
        }
      });
      return next;
    });
  }, [actualActuators]);

  useEffect(() => {
    if (modePreview && displayMode === deviceState.mode) setModePreview(null);
  }, [deviceState.mode, modePreview, displayMode]);

  useEffect(() => {
    if (!Object.keys(sceneActuatorOverrides).length && modePreview == null) return undefined;
    const timer = window.setTimeout(() => {
      setSceneActuatorOverrides({});
      setModePreview(null);
    }, 8500);
    return () => window.clearTimeout(timer);
  }, [sceneActuatorOverrides, modePreview]);

  const allowedActuators = useMemo(() => {
    const allowed = session?.role === "admin" || session?.role === "resident"
      ? new Set([...DEVICES.map((item) => item.id), ...LIGHT_ROOM_ACTUATORS])
      : new Set(["led", "light_salon"]);
    if ((session?.role === "admin" || session?.role === "resident")
      && (session.demo || session.features?.garden)) allowed.add("pump");
    // Les droits serveur restent la source de vérité ; cette vérification
    // évite seulement d’afficher un bouton impossible pour le compte courant.
    return allowed;
  }, [session?.role, session?.demo, session?.features?.garden]);
  const temperature = measurements.temperature?.value;
  const parsedTemperature = temperature == null ? null : Number(temperature);
  const temperatureValue = parsedTemperature != null && Number.isFinite(parsedTemperature) ? parsedTemperature : null;
  const predictionAvailable = prediction?.available === true;
  const presence = Number(measurements.presence?.value) === 1;
  const rawAirQuality = measurements.gas?.value;
  const airQuality = rawAirQuality == null ? Number.NaN : Number(rawAirQuality);
  const airQualityLabel = !Number.isFinite(airQuality)
    ? "Mesure indisponible"
    : airQuality < 35 ? "Air sain" : airQuality < 60 ? "Air à surveiller" : "Alerte air";
  const activeDeviceCount = ["fan", "buzzer", "pump"].filter((key) => isOn(actuators[key])).length
    + LIGHT_ROOMS.filter((room) => isOn(
      room.id === "salon" && actuators.light_salon === undefined ? actuators.led : actuators[room.actuator],
    )).length
    + (isOn(actuators.door) ? 1 : 0);
  let homeStatus = "Connexion à votre maison…";
  if (latest) {
    if (isOn(actuators.buzzer)) homeStatus = session.demo ? "Alarme sonore simulée active · bip dans le navigateur" : "Une alerte sonore est active";
    else if (isOn(actuators.door)) homeStatus = "La porte d’entrée est ouverte";
    else if (isOn(actuators.fan)) homeStatus = "L’air est en cours de renewal";
    else if (presence) homeStatus = "Vous êtes à la maison, tout est en ordre";
    else homeStatus = "La maison est en mode veille";
  }
  const comfortLabel = temperatureValue == null
    ? "En attente"
    : temperatureValue >= 28 ? "Plutôt chaud" : temperatureValue <= 18 ? "Plutôt frais" : "Confortable";
  const dialProgress = temperatureValue == null
    ? 0
    : Math.max(0, Math.min(1, (temperatureValue - 10) / 30)) * 300;

  function focusRoom(roomId) {
    setSelectedRoom(roomId);
    setRoomFocusSignal((value) => value + 1);
  }

  async function handleLogin(event) {
    event.preventDefault();
    setLoginError("");
    setBusy(true);
    setBusyAction("login");
    try {
      const data = await apiRequest("/api/auth/login", null, {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      const nextSession = { token: data.token, role: data.role, username: data.username || username, id: data.id, features: data.features || {} };
      localStorage.setItem("smart-home-session", JSON.stringify(nextSession));
      setSession(nextSession);
      setPassword("");
      setBusy(false);
      setBusyAction("");
    } catch (error) {
      setLoginError(error.message);
      setBusy(false);
      setBusyAction("");
    }
  }

  async function enterDemo() {
    setLoginError("");
    setBusy(true);
    setBusyAction("demo");
    try {
      if (!validDemoMetrics(demoModelMetrics)) {
        throw new Error("Les statistiques de démonstration sont introuvables ou invalides.");
      }
      const now = new Date();
      const snapshot = createDemoSnapshot(now);
      commitSnapshot(snapshot);
      setModels({ selected: "random_forest", models: demoModelMetrics.models });
      setPrediction(makeDemoPrediction("random_forest", snapshot));
      setApiError("");
      setSceneActuatorOverrides({});
      setModePreview(null);
      setActiveScene("");
      setSession({ role: "resident", username: "Alex", demo: true, features: { garden: true, air_quality: true, voice_assistant: true } });
    } catch (error) {
      setLoginError(error.message);
    } finally {
      setBusy(false);
      setBusyAction("");
    }
  }

  function clearCommandPreview(actuator) {
    if (["led", "fan", "door", "buzzer", "pump"].includes(actuator) || isRoomLightActuator(actuator)) {
      setSceneActuatorOverrides((current) => {
        const next = { ...current };
        delete next[actuator];
        return next;
      });
    }
    if (actuator === "mode") setModePreview(null);
  }

  function trackCommand(commandId, actuator, token) {
    const check = async () => {
      if (!sessionRef.current?.token) return;
      try {
        const result = await apiRequest(`/api/commands/${commandId}`, token);
        if (sessionRef.current?.token !== token) return;
        if (result.status === "done") {
          clearCommandPreview(actuator);
          setNotice({ type: "success", text: `Commande confirmée · ${actuator}` });
          refresh(token);
          return;
        }
        if (result.status === "rejected" || result.status === "expired") {
          clearCommandPreview(actuator);
          setNotice({ type: "error", text: result.reason || "La commande a été refusée par l’appareil." });
          refresh(token);
          return;
        }
        const timer = window.setTimeout(check, 1200);
        commandTimersRef.current.add(timer);
      } catch (error) {
        if (error.status === 401) signOut();
      }
    };
    const timer = window.setTimeout(check, 900);
    commandTimersRef.current.add(timer);
  }

  async function sendCommand(actuator, value) {
    if (commandBusyRef.current) return false;
    if (!allowedActuators.has(actuator)) {
      setNotice({ type: "error", text: "Votre rôle ne permet pas cette commande." });
      return false;
    }
    if (actuator === "pump" && !session.demo && !session.features?.garden) {
      setNotice({ type: "error", text: "Le module jardin est désactivé pour ce compte." });
      return false;
    }
    // Web Audio must be unlocked by the user gesture before the simulated
    // command is committed. Connected mode never plays browser audio.
    if (session.demo && actuator === "buzzer" && value === "on") primeDemoAlarmAudio();
    setSelected(actuator);
    setActiveScene("");
    updateCommandBusy(actuator);
    const sceneActuator = ["led", "fan", "door", "buzzer", "pump"].includes(actuator) || isRoomLightActuator(actuator);
    if (sceneActuator) {
      setSceneActuatorOverrides((current) => ({
        ...current,
        [actuator]: actuator === "door" ? value === "open" : value === "on",
      }));
    }
    if (actuator === "mode") setModePreview(value);
    try {
      if (session.demo) {
        await new Promise((resolve) => window.setTimeout(resolve, 420));
        if (sessionRef.current !== session) return false;
        const next = applyDemoCommand(latestRef.current, actuator, value);
        commitSnapshot(next);
        setPrediction(makeDemoPrediction(models?.selected || "random_forest", next));
        if (next.commandStatus === "rejected") {
          clearCommandPreview(actuator);
          setNotice({ type: "error", text: next.commandReason || "Commande refusée par la règle locale de sécurité." });
          return false;
        }
        setNotice({
          type: "success",
          text: actuator === "buzzer"
            ? value === "on"
              ? "Alarme simulée activée · bip répété dans le navigateur."
              : "Alarme simulée désactivée · bip arrêté."
            : `Commande confirmée · simulateur local (${actuator} : ${value}).`,
        });
        return true;
      }
      const result = await apiRequest("/api/commands", session.token, {
        method: "POST",
        body: JSON.stringify({ actuator, value }),
      });
      if (sessionRef.current?.token !== session.token) return false;
      setNotice({ type: "info", text: "Commande envoyée · en attente de confirmation de l’ESP32." });
      trackCommand(result.id, actuator, session.token);
      refresh(session.token);
      return true;
    } catch (error) {
      if (sessionRef.current !== session) return false;
      clearCommandPreview(actuator);
      if (error.status === 401) {
        signOut();
        setLoginError("Votre session a expiré. Veuillez vous reconnecter.");
      }
      setNotice({ type: "error", text: error.message });
      return false;
    } finally {
      updateCommandBusy("");
    }
  }

  async function sendScenario(scenario) {
    let sentCommands = 0;
    const partialFailure = () => sentCommands > 0 ? { ok: false, sent: sentCommands } : false;
    if (commandBusyRef.current) return false;
    const deniedCommand = scenario.commands.find(({ actuator }) => !allowedActuators.has(actuator));
    const unavailable = scenario.allowed === false || (!session.demo && (scenario.demo_only || scenario.demoOnly));
    if (unavailable || deniedCommand || scenario.commands.some(({ actuator }) => actuator === "pump" && !session.demo && !session.features?.garden)) {
      setNotice({ type: "error", text: "Votre rôle ou vos modules ne permettent pas ce scénario." });
      return false;
    }
    if (session.demo && scenario.commands.some(({ actuator, value }) => actuator === "buzzer" && value === "on")) {
      primeDemoAlarmAudio();
    }
    setActiveScene(scenario.id);
    updateCommandBusy(`scene:${scenario.id}`);
    scenario.commands.forEach(({ actuator, value }) => {
      if (["led", "fan", "door", "buzzer", "pump"].includes(actuator) || isRoomLightActuator(actuator)) {
        setSceneActuatorOverrides((current) => ({
          ...current,
          [actuator]: actuator === "door" ? value === "open" : value === "on",
        }));
      }
      if (actuator === "mode") setModePreview(value);
    });
    try {
      if (session.demo) {
        await new Promise((resolve) => window.setTimeout(resolve, 520));
        if (sessionRef.current !== session) return false;
        const next = applyDemoScenario(latestRef.current, scenario);
        commitSnapshot(next);
        setPrediction(makeDemoPrediction(models?.selected || "random_forest", next));
        if (next.commandStatus === "rejected") {
          setSceneActuatorOverrides({});
          setModePreview(null);
          setNotice({ type: "error", text: next.commandReason || "Le scénario a été bloqué par une règle locale de sécurité." });
          return false;
        }
        setNotice({ type: "success", text: `Scénario ${scenario.label} activé · simulation locale.` });
        return true;
      } else {
        for (const command of scenario.commands) {
          if (sessionRef.current?.token !== session.token) return partialFailure();
          await apiRequest("/api/commands", session.token, {
            method: "POST",
            body: JSON.stringify(command),
          });
          sentCommands += 1;
        }
        setNotice({ type: "info", text: `Scénario ${scenario.label} envoyé · confirmation en cours.` });
        refresh(session.token);
        return true;
      }
    } catch (error) {
      if (sessionRef.current !== session) return partialFailure();
      setSceneActuatorOverrides({});
      setModePreview(null);
      setNotice({ type: "error", text: error.message });
      // Ne pas transformer un scénario partiellement envoyé en échec « zéro ».
      // AssistantPanel utilise ce compteur pour décrire précisément l'état.
      return partialFailure();
    } finally {
      updateCommandBusy("");
    }
  }

  async function selectModel(model_id) {
    setModels((value) => ({ ...value, selected: model_id }));
    if (session.demo) {
      setPrediction(makeDemoPrediction(model_id, latestRef.current));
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
      if (choice.outcome === "accepted") setNotice({ type: "success", text: "Installation lancée." });
      setInstallPrompt(null);
    } catch (error) {
      setNotice({ type: "error", text: `Installation impossible : ${error.message}` });
    }
  }

  if (!session) {
    return (
      <main className="login-page">
        <ThemeToggle theme={theme} onToggle={toggleTheme} className="login-theme-toggle" />
        <div className="login-art">
          <Suspense fallback={<div className="scene-3d-loading" role="status">Préparation du jumeau 3D…</div>}>
            <HouseScene3D
              deviceState={DEMO_PREVIEW_STATE}
              measurements={PREVIEW_MEASUREMENTS}
              theme={theme}
              presentation
              onShowPlan={enterDemo}
            />
          </Suspense>
          <div className="login-art-shade" aria-hidden="true" />
          <div className="login-art-copy">
            <span className="login-art-kicker"><span /> VOTRE MAISON, EN MOUVEMENT</span>
            <h2>Le confort.<br />En un regard.</h2>
            <p>Un jumeau numérique vivant pour comprendre,<br />contrôler et anticiper chaque détail.</p>
          </div>
          <div className="login-art-badges" aria-hidden="true">
            <span><Thermometer size={14} /> 23,4°</span>
            <span><Wind size={14} /> Air sain</span>
            <span><ShieldCheck size={14} /> Sécurisée</span>
          </div>
        </div>
        <section className="login-card">
          <Brand />
          <p className="eyebrow">MAISON CONNECTÉE</p>
          <h1>Votre maison.<br />À votre façon.</h1>
          <p className="login-description">Retrouvez vos appareils, vos capteurs et votre confort au même endroit.</p>
          <div className="login-features">
            <span><Box size={14} /> Jumeau 3D interactif</span>
            <span><Activity size={14} /> Capteurs en direct</span>
            <span><Sparkles size={14} /> Scénarios intelligents</span>
          </div>
          <form onSubmit={handleLogin} className="login-form">
            <label htmlFor="username">Identifiant</label>
            <div className="login-input">
              <UserRound size={16} />
              <input
                id="username"
                name="username"
                autoComplete="username"
                placeholder="Votre identifiant"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                required
              />
            </div>
            <label htmlFor="password">Mot de passe</label>
            <div className="login-input">
              <ShieldCheck size={16} />
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Votre mot de passe"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <button type="button" className="password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}>
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {loginError && <p className="form-error" role="alert">{loginError}</p>}
            <button className="primary-button login-submit" disabled={busy}>
              {busyAction === "login" ? "Connexion…" : <>Se connecter <span>→</span></>}
            </button>
          </form>
          <div className="login-divider"><span>ou découvrir sans compte</span></div>
          <button type="button" className="demo-button" onClick={enterDemo} disabled={busy}>
            {busyAction === "demo" ? "Préparation de la maison…" : <><Sparkles size={16} /> Explorer la démo 3D <span>→</span></>}
          </button>
          <p className="demo-caption">Aucune installation requise · mesures et commandes simulées</p>
          <p className="login-foot"><ShieldCheck size={14} /> Connexion sécurisée · API Smart Home</p>
        </section>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <aside className="dock" aria-label="Navigation principale">
        <a
          className={`dock-brand ${activeSection === "overview" ? "active" : ""}`}
          href="#overview"
          aria-label="Maison · vue globale"
          title="Maison · vue globale"
          aria-current={activeSection === "overview" ? "location" : undefined}
          onClick={(event) => { event.preventDefault(); navigateTo("overview"); }}
        ><BrandMark /></a>
        <nav className="dock-nav" aria-label="Maison, pièces et fonctions">
          {AREA_NAV.map(({ id, label, Icon }) => (
            <DockLink key={id} href={`#${id}`} label={label} active={activeSection === id} onClick={(event) => { event.preventDefault(); navigateTo(id); }}><Icon /></DockLink>
          ))}
          <div className="dock-nav-divider" aria-hidden="true" />
          <DockLink href="#climate" label="Climat" active={activeSection === "climate"} onClick={(event) => { event.preventDefault(); navigateTo("climate"); }}><Thermometer /></DockLink>
          <DockLink href="#history" label="Historique" active={activeSection === "history"} onClick={(event) => { event.preventDefault(); navigateTo("history"); }}><Clock3 /></DockLink>
          <DockLink href="#devices" label="Appareils" active={activeSection === "devices"} onClick={(event) => { event.preventDefault(); navigateTo("devices"); }}><LayoutDashboard /></DockLink>
          <DockLink href="#energy" label="Énergie" active={activeSection === "energy"} onClick={(event) => { event.preventDefault(); navigateTo("energy"); }}><ChartNoAxesColumnIncreasing /></DockLink>
          <DockLink href="#activity" label="Activité" active={activeSection === "activity"} onClick={(event) => { event.preventDefault(); navigateTo("activity"); }}><Activity /></DockLink>
          <DockLink href="#modules" label="Modules intelligents" active={activeSection === "modules"} onClick={(event) => { event.preventDefault(); navigateTo("modules"); }}><Sparkles /></DockLink>
          {session.role === "admin" && !session.demo && <DockLink href="#badges" label="Badges RFID" active={activeSection === "badges"} onClick={(event) => { event.preventDefault(); navigateTo("badges"); }}><ShieldCheck /></DockLink>}
        </nav>
        <div className="dock-bottom">
          <button className="dock-icon" title="Aide" aria-label="Aide" onClick={() => setHelpOpen(true)}><CircleHelp /></button>
          <button className="dock-profile" onClick={signOut} title="Se déconnecter" aria-label="Se déconnecter">
            {(session.username || "U").slice(0, 1).toUpperCase()}
          </button>
        </div>
      </aside>

      <nav className="mobile-nav" aria-label="Navigation mobile">
        {MOBILE_NAV.map(({ id, label, Icon }) => (
          <button
            type="button"
            key={id}
            className={activeSection === id ? "active" : ""}
            aria-current={activeSection === id ? "location" : undefined}
            onClick={() => navigateTo(id)}
          >
            <Icon size={19} strokeWidth={1.7} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <main className="dashboard" id="overview">
        <header className="topbar">
          <div className="topbar-brand"><Brand /></div>
          <div className="topbar-spacer" />
          <div className={`connection-pill ${session.demo ? "demo" : device.online ? "online" : "offline"}`}>
            {session.demo ? <Sparkles size={15} /> : device.online ? <Wifi size={15} /> : <WifiOff size={15} />}
            <span>{session.demo ? "Démo · simulation locale" : device.online ? "Maison connectée" : "En attente de l’ESP32"}</span>
          </div>
          <span className="topbar-divider" />
          <div className="last-update"><Clock3 size={14} /><span>{updatedAt ? `Mis à jour à ${formatTime(updatedAt.toISOString())}` : "Synchronisation…"}</span></div>
          <button className="icon-button refresh-button" onClick={() => refresh(session.token)} title="Actualiser" aria-label="Actualiser"><RefreshCw size={17} /></button>
          <ThemeToggle theme={theme} onToggle={toggleTheme} className="desktop-theme-toggle" />
          {!isInstalled && (
            <button className="icon-button install-button" onClick={handleInstall} title={installPrompt ? "Installer l’application" : "Conseils pour installer sur mobile"} aria-label="Installer Maison sur mobile"><Download size={16} /></button>
          )}
          <button className="profile-button" onClick={signOut} title="Se déconnecter" aria-label="Se déconnecter">{(session.username || "U").slice(0, 1).toUpperCase()}</button>
        </header>

        <section className="welcome-row">
          <div>
            <p className="eyebrow">VUE D’ENSEMBLE · {device.name || "MAISON"}</p>
            <h1>{greeting()}, {session.username}</h1>
            <p className="welcome-sub">{homeStatus}</p>
          </div>
          <div className="welcome-actions">
            <span className="home-health"><span className="status-dot" />{activeDeviceCount} équipement{activeDeviceCount > 1 ? "s" : ""} actif{activeDeviceCount > 1 ? "s" : ""}</span>
          </div>
        </section>

        {apiError && (
          <div className="api-warning" role="status"><WifiOff size={17} /><p>{apiError}</p><button onClick={() => refresh(session.token)}>Réessayer</button></div>
        )}

        <div className="dashboard-grid">
          <div className="main-column">
            <section className="house-card glass-card" id="house-view">
              <div className="house-card-header">
                <div className="house-heading">
                  <span className="house-heading-icon"><House size={18} /></span>
                  <div><p className="eyebrow">JUMEAU NUMÉRIQUE</p><h2>{device.name || "Votre maison"}</h2></div>
                </div>
                <div className="house-tools">
                  <div className="scene-view-toggle" role="tablist" aria-label="Vue de la maison">
                    <button type="button" role="tab" aria-selected={sceneView === "3d"} className={sceneView === "3d" ? "selected" : ""} onClick={() => setSceneView("3d")}><Box size={14} /> 3D</button>
                    <button type="button" role="tab" aria-selected={sceneView === "plan"} className={sceneView === "plan" ? "selected" : ""} onClick={() => setSceneView("plan")}><LayoutDashboard size={14} /> Plan</button>
                  </div>
                </div>
              </div>

              <div className="scene-viewport">
                {sceneView === "3d" ? (
                  <div className="scene-3d-panel" role="tabpanel" aria-label="Vue 3D de la maison">
                    <Suspense fallback={<div className="scene-3d-loading" role="status">Chargement du rendu 3D…</div>}>
                      <HouseScene3D
                        deviceState={sceneDeviceState}
                        optimisticActuators={sceneActuatorOverrides}
                        theme={theme}
                        measurements={measurements}
                        allowedActuators={allowedActuators}
                        commandBusy={commandBusy}
                        onCommand={sendCommand}
                        focusRequest={sceneFocusSignal}
                        focusArea={sceneFocusArea}
                        onCameraChange={(id) => {
                          // Les vues techniques ne sont pas des sections du dock
                          // ni des pièces du plan 2D.
                          if (id === "electronique" || id === "capteurs") return;
                          setActiveSection(id);
                          if (AREA_NAV.some((area) => area.id === id)) {
                            setSelectedRoom(planRoomForArea(id));
                          } else if (id === "overview") {
                            setSelectedRoom("overview");
                          }
                          if (NAV_SECTION_IDS.includes(id) && window.location.hash !== `#${id}`) {
                            window.history.pushState(null, "", `#${id}`);
                          }
                        }}
                        onShowPlan={() => setSceneView("plan")}
                      />
                    </Suspense>
                    <div className="scene-3d-vignette" aria-hidden="true" />
                    <div className="scene-3d-sensors" aria-label="Dernières mesures">
                      <span><Thermometer size={14} /><strong>{temperatureValue == null ? "—" : temperatureValue.toFixed(1)}°</strong></span>
                      <span><Droplets size={14} /><strong>{formatValue(measurements.humidity?.value, measurements.humidity?.unit || "%")}</strong></span>
                      <span className="air-sensor" title={`Indice de gaz : ${airQualityLabel}`}><Wind size={14} /><strong>{Number.isFinite(airQuality) ? `${Math.round(airQuality)} /100` : "—"}</strong></span>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="room-segments" role="tablist" aria-label="Pièces de la maison">
                      {AREA_NAV.map((room) => (
                        <button key={room.id} role="tab" aria-selected={selectedRoom === room.id} className={selectedRoom === room.id ? "selected" : ""} onClick={() => focusRoom(room.id)}>{room.label}</button>
                      ))}
                    </div>
                    <FloorPlan
                      measurements={measurements}
                      deviceState={sceneDeviceState}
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

              <SceneBar scenarios={session.demo ? DEMO_SCENARIOS : DEMO_SCENARIOS.filter((scenario) => !scenario.demoOnly)} activeScene={activeScene} onSelect={sendScenario} busy={commandBusy} disabled={!allowedActuators.has("mode") || Boolean(commandBusy)} />
              <div className="house-card-footer">
                {sceneView === "3d" ? (
                  <><span><span className="legend-dot active-dot" /> {session.demo ? "Simulation locale" : "Vue temps réel"}</span><span className="model-note">8 capteurs distribués · 24 câbles · glisser pour explorer</span></>
                ) : (
                  <><span><span className="legend-dot active-dot" /> Plan interactif</span><span className="model-note">Sélectionner une pièce</span></>
                )}
              </div>
            </section>

            <section className="sensor-section" id="climate">
              <div className="section-heading"><div><p className="eyebrow">ENVIRONNEMENT INTÉRIEUR</p><h2>Capteurs</h2></div><span className="section-caption">{session.demo ? "Données simulées" : "Mesures récentes"}</span></div>
              <div className="sensor-grid">
                {SENSORS.map(({ id, label, unit, Icon, tint }) => {
                  const reading = measurements[id];
                  const value = formatSensorReading(id, reading, unit);
                  return (
                    <article className="sensor-card glass-card" key={id} data-sensor={id} title={`${label} : ${value}`}>
                      <span className={`sensor-icon ${tint}`}><Icon size={17} strokeWidth={1.7} /></span>
                      <div className="sensor-copy"><span>{label}</span><strong>{value}</strong></div>
                      <span className="sensor-time">
                        {session.demo
                          ? "SIMULÉ"
                          : reading
                            ? <time dateTime={reading.timestamp}>{formatTime(reading.timestamp) || "API"}</time>
                            : "En attente"}
                      </span>
                    </article>
                  );
                })}
              </div>
            </section>

            <HistoryCard
              session={session}
              snapshot={latest}
              token={session.token}
              refreshKey={updatedAt?.getTime() || 0}
            />

            <section className="energy-card glass-card" id="energy">
              <div className="energy-heading">
                <div className="energy-title"><span className="energy-icon"><Sun size={17} /></span><div><p className="eyebrow">PRODUCTION & CONSOMMATION</p><h2>Énergie de la maison</h2></div></div>
                <span className={hasEnergyData ? "live-pill" : "unavailable-pill"}>{energyBadge}</span>
              </div>
              {energy?.available ? (
                <div className="solar-estimate">
                  <div className="energy-subheading">
                    <div><p className="eyebrow">PRODUCTION SOLAIRE</p><h3>{energy.simulated ? "Estimation du toit" : "Production du toit"}</h3></div>
                    <span className={`energy-source-pill ${energy.simulated ? "estimated" : "measured"}`}>{energy.simulated ? "ESTIMATION SIMULÉE" : "MESURE API"}</span>
                  </div>
                  <div className="solar-hero">
                    <div><span>{energy.simulated ? "Estimation journalière" : "Production journalière"}</span><strong>{energyNumber(energy.daily ?? energy.today)} <small>kWh</small></strong></div>
                    <span className="solar-hero-icon"><Sun size={25} /></span>
                  </div>
                  <div className="energy-stats">
                    <div><span>Puissance moyenne de l’heure</span><strong>{energyNumber(energy.currentPowerKw)} <small>kW</small></strong></div>
                    <div><span>Aujourd’hui</span><strong>{energyNumber(energy.today)} <small>kWh</small></strong></div>
                    <div><span>Puissance installée</span><strong>{energyNumber(energy.assumptions?.installedPowerKw)} <small>kWp</small></strong></div>
                  </div>
                  <EnergyChart energy={energy} />
                  {energy.simulated && energy.assumptions && (
                    <details className="solar-assumptions">
                      <summary>Voir les hypothèses et la formule <ChevronDown size={14} /></summary>
                      <div className="solar-assumptions-body">
                        <p>Estimation de démonstration uniquement. Elle ne représente pas la production de votre installation.</p>
                        <dl>
                          <div><dt>Panneaux</dt><dd>{energy.assumptions.panelCount} × {energy.assumptions.panelPowerWp} Wp</dd></div>
                          <div><dt>Irradiation supposée</dt><dd>{energy.assumptions.irradianceKwhM2Day} kWh/m²/jour</dd></div>
                          <div><dt>Rendement global supposé</dt><dd>{Math.round(energy.assumptions.performanceRatio * 100)} %</dd></div>
                          <div><dt>Profil</dt><dd>{energy.assumptions.location}</dd></div>
                        </dl>
                        <code>{energy.formula}</code>
                        <code>{energy.powerFormula}</code>
                        <p className="solar-formula-detail">{energy.assumptions.panelCount} × {energy.assumptions.panelPowerWp / 1000} kWp × {energy.assumptions.irradianceKwhM2Day} × {energy.assumptions.performanceRatio} = {energyNumber(energy.daily)} kWh/jour.</p>
                      </div>
                    </details>
                  )}
                  <p className="energy-caption">{energy.simulated ? "Estimation locale · non mesurée." : "Valeurs renvoyées par l’API."}</p>
                </div>
              ) : (
                <div className="energy-empty solar-unavailable">
                  <span className="energy-empty-icon"><Sun size={25} /></span>
                  <div><strong>Production solaire indisponible</strong><p>En mode connecté, seule une mesure de production fournie par l’API serait affichée. Le capteur LDR ne suffit pas à calculer une énergie.</p><span className="energy-honesty"><ShieldCheck size={13} /> Aucune estimation inventée.</span></div>
                </div>
              )}
              <ConsumptionPanel
                consumption={consumptionSource}
                period={energyPeriod}
                onPeriodChange={setEnergyPeriod}
                demo={session.demo}
              />
            </section>

          </div>

          <aside className="widget-column">
            <section className="climate-card glass-card">
              <div className="widget-heading"><div><p className="eyebrow">CONFORT</p><h2>Température</h2></div><span className="climate-status"><span /> {session.demo ? "Simulation" : device.online ? "En direct" : "Hors ligne"}</span></div>
              <div className="climate-body">
                <div className="climate-dial" data-dial-progress={dialProgress.toFixed(2)}>
                  <svg className="dial-ring" viewBox="0 0 124 124" aria-hidden="true">
                    <circle className="dial-track" cx="62" cy="62" r="55" pathLength="300" transform="rotate(135 62 62)" />
                    {dialProgress > 0 && <circle className="dial-progress" cx="62" cy="62" r="55" pathLength="300" strokeDasharray={`${dialProgress} 300`} transform="rotate(135 62 62)" />}
                  </svg>
                  <div className="dial-inner"><Thermometer size={18} strokeWidth={1.5} /><strong>{temperatureValue == null ? "—" : temperatureValue.toFixed(1)}<small>{temperatureValue == null ? "" : "°"}</small></strong><span>{comfortLabel}</span></div>
                </div>
                <div className="climate-meta"><span>Humidité</span><strong>{formatValue(measurements.humidity?.value, measurements.humidity?.unit || "%")}</strong><span>Luminosité</span><strong>{formatValue(measurements.light?.value, measurements.light?.unit || "lux")}</strong></div>
              </div>
              <Sparkline points={history} unit="température" id="climate" />
              <p className="climate-footnote">Lecture du capteur · aucun thermostat commandable configuré</p>
            </section>

            <section className="devices-card glass-card" id="devices">
              <div className="widget-heading"><div><p className="eyebrow">À PORTÉE DE MAIN</p><h2>Appareils</h2></div><span className="device-count">{DEVICES.length}</span></div>
              <div className="device-list">
                {DEVICES.map((item) => {
                  const state = item.id === "mode" ? displayMode : actuators[item.id];
                  const active = item.id === "mode" ? state === "auto" : isOn(state);
                  const allowed = allowedActuators.has(item.id);
                  const waiting = Boolean(commandBusy);
                  const Icon = item.Icon;
                  const status = item.id === "mode"
                    ? state === "manual" ? "Manuel" : "Automatique"
                    : item.kind === "door"
                      ? state == null ? "État non remonté" : active ? "Ouverte" : "Fermée"
                      : state === "open" ? "Ouverte"
                        : state === "on" || state === true ? "Activé"
                          : state === "off" || state === false ? "Désactivé" : "État non remonté";
                  return (
                    <div className={`device-row ${selected === item.id ? "selected" : ""}`} key={item.id}>
                      <button className={`device-symbol ${active ? "active" : ""}`} onClick={() => setSelected(item.id)} aria-label={`Sélectionner ${item.label}`}><Icon size={17} strokeWidth={1.65} /></button>
                      <button className="device-description" onClick={() => setSelected(item.id)}>
                        <strong>{item.label}</strong>
                        <span>{item.room} · {status}{item.id === "buzzer" && session.demo ? " · bip simulé" : ""}</span>
                      </button>
                      {item.kind === "mode" ? (
                        <select className="mode-control" aria-label="Mode maison" value={state || "auto"} disabled={!allowed || waiting} onChange={(event) => sendCommand("mode", event.target.value)}><option value="auto">Auto</option><option value="manual">Manuel</option></select>
                      ) : (
                        <button
                          role="switch"
                          aria-checked={active}
                          className={`ios-toggle ${active ? "on" : ""}`}
                          disabled={!allowed || waiting}
                          aria-label={item.kind === "door" ? active ? "Fermer la porte" : "Ouvrir la porte" : `${active ? "Désactiver" : "Activer"} ${item.label}`}
                          onClick={() => sendCommand(item.id, item.kind === "door" ? active ? "closed" : "open" : active ? "off" : "on")}
                        ><span /></button>
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="device-note"><ShieldCheck size={13} /> {session.demo ? "Commandes locales simulées · alarme audible dans le navigateur · aucun MQTT." : "Les commandes respectent les droits du compte."}</p>
            </section>

            <RoomLightsCard
              actuators={actuators}
              allowedActuators={allowedActuators}
              commandBusy={commandBusy}
              onCommand={sendCommand}
              demo={session.demo}
            />

            <section className="prediction-card glass-card">
              <div className="widget-heading"><div><p className="eyebrow">INTELLIGENCE MAISON</p><h2>Prédiction</h2></div><span className={`prediction-orb ${predictionAvailable ? "ready" : ""}`}><Sparkles size={16} /></span></div>
              {predictionAvailable ? (
                <div className="prediction-result"><strong>{Math.round(Number(prediction.probability) * 100)}<small>%</small></strong><div><b>{prediction.label ? "Présence attendue" : "Aucune présence prévue"}</b><span>Dans {prediction.horizon_min ?? "—"} min · {prediction.model_version || "modèle IA"}</span></div></div>
              ) : <p className="prediction-empty">{prediction?.reason || "En attente des mesures nécessaires."}</p>}
              {predictionAvailable && <p className="prediction-insight"><Sparkles size={13} />{prediction.suggestion || "Analyse en cours"}</p>}
              {session.demo && <p className="demo-prediction-note">Illustration simulée, pas une prédiction de votre maison.</p>}
              <label className="model-label" htmlFor="model-select">Modèle de prédiction</label>
              <div className="select-wrap"><select id="model-select" className="model-select" value={models?.selected || ""} disabled={!models?.models?.length} onChange={(event) => selectModel(event.target.value)}>{models?.models?.length ? models.models.map((model) => <option key={model.id} value={model.id}>{model.name || MODEL_NAMES[model.id] || model.id}</option>) : <option value="">Indisponible</option>}</select><ChevronDown size={15} /></div>
              <details className="model-details">
                <summary><span>Comparer les 4 modèles</span><ChevronDown size={14} /></summary>
                <div className="ml-model-grid">
                  {(models?.models || []).map((model) => (
                    <button type="button" key={model.id} className={`ml-model-card ${models?.selected === model.id ? "selected" : ""}`} onClick={() => selectModel(model.id)} aria-pressed={models?.selected === model.id}>
                      <span className="ml-model-name">{model.name || MODEL_NAMES[model.id] || model.id}</span><strong>{`${(model.f1 * 100).toFixed(1)}%`}</strong><span className="ml-model-f1">F1-score</span><span className="ml-metric"><span>Précision</span><b>{(model.precision * 100).toFixed(1)}%</b></span><span className="ml-metric"><span>Rappel</span><b>{(model.recall * 100).toFixed(1)}%</b></span><span className="ml-metric"><span>Exactitude</span><b>{(model.accuracy * 100).toFixed(1)}%</b></span>
                    </button>
                  ))}
                </div>
                {models?.models?.length > 0 && <p className="ml-evaluation-note">{models.models[0].test_samples.toLocaleString("fr-FR")} exemples de test synthétiques · baseline persistance F1 {(demoModelEvaluation.test.Persistance.F1 * 100).toFixed(1)} % · ces scores ne mesurent pas les performances sur votre maison.</p>}
                <div className="confusion-matrix">
                  <img src={confusionMatrix} alt="Matrice de confusion du modèle Random Forest sur le jeu de test synthétique" />
                  <div><strong>Matrice de confusion</strong><p>Random Forest · test chronologique réservé, données synthétiques.</p></div>
                </div>
              </details>
            </section>

            <section className="activity-card glass-card" id="activity">
              <div className="widget-heading"><div><p className="eyebrow">JOURNAL DE LA MAISON</p><h2>Activité récente</h2></div><span className="live-pill"><span className="status-dot" /> EN DIRECT</span></div>
              <ActivityFeed events={events} />
            </section>

            <BadgesCard session={session} token={session.token} refreshKey={updatedAt?.getTime() || 0} />
          </aside>
        </div>

        <ModulesPanel
          session={session}
          token={session.token}
          measurements={measurements}
          actuators={actuators}
          device={device}
          onCommand={sendCommand}
          onScenario={sendScenario}
          onProfile={applyProfile}
          refreshKey={updatedAt?.getTime() || 0}
        />

        <footer className="dashboard-footer"><span>maison. <b>·</b> {session.demo ? "Données simulées localement" : "Données issues de votre installation"}</span><span>Actualisation automatique toutes les {session.demo ? "5" : "10"} secondes</span></footer>
      </main>

      {notice && <div className={`toast ${notice.type}`} role="status"><span>{notice.type === "success" ? "✓" : notice.type === "error" ? "!" : "→"}</span>{notice.text}<button onClick={() => setNotice(null)} aria-label="Fermer"><X size={15} /></button></div>}
      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
    </div>
  );
}

function ThemeToggle({ theme, onToggle, className = "" }) {
  const isDark = theme === "dark";
  const label = isDark ? "Activer le mode clair" : "Activer le mode sombre";
  return (
    <button
      type="button"
      className={`icon-button theme-toggle ${className}`}
      onClick={onToggle}
      title={label}
      aria-label={label}
      aria-pressed={theme === "light"}
      data-theme-toggle="true"
      data-theme-mode={theme}
    >
      {isDark ? <Sun size={17} strokeWidth={1.7} /> : <Moon size={17} strokeWidth={1.7} />}
    </button>
  );
}

function BrandMark() {
  return <span className="brand-mark"><House size={20} strokeWidth={1.7} /></span>;
}

function Brand() {
  return <a className="brand" href="#overview"><BrandMark /><span>maison<span className="brand-period">.</span></span></a>;
}

function DockLink({ href, label, active = false, onClick, children }) {
  return <a className={`dock-link ${active ? "active" : ""}`} href={href} title={label} aria-label={label} aria-current={active ? "location" : undefined} onClick={onClick}>{React.cloneElement(children, { size: 19, strokeWidth: 1.65 })}</a>;
}

const root = createRoot(document.getElementById("root"));
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
root.render(<App />);
