import React, { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Droplets, Mic2, Sprout, UsersRound, Wind } from "lucide-react";
import { apiRequest } from "./api";
import "./modules.css";

const MODULE_META = {
  garden: { label: "Jardin automatisé", Icon: Sprout, description: "Mesure l’humidité du sol et commande la pompe d’arrosage." },
  air_quality: { label: "Qualité de l’air", Icon: Wind, description: "Particules fines et indice de gaz, avec alerte en direct." },
  voice_assistant: { label: "Assistant vocal", Icon: Mic2, description: "Dictée de commandes locales en français." },
};
const FEATURE_NAMES = ["garden", "air_quality", "voice_assistant"];
const ROLE_LABELS = { admin: "Administrateur", resident: "Résident", invite: "Invité" };

function reading(measurements, name, fallbackUnit = "") {
  const item = measurements?.[name];
  if (!item || item.value == null || !Number.isFinite(Number(item.value))) return "—";
  const value = Number(item.value);
  return `${value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} ${item.unit || fallbackUnit}`.trim();
}

function isOn(value) {
  return value === true || value === "on" || value === "open";
}

export default function ModulesPanel({
  session,
  token,
  measurements = {},
  actuators = {},
  onCommand,
  onProfile,
  refreshKey = 0,
}) {
  const demo = Boolean(session.demo);
  const isAdmin = session.role === "admin" && !demo;
  const [profile, setProfile] = useState(null);
  const [users, setUsers] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [adminOpen, setAdminOpen] = useState(false);
  const [newUser, setNewUser] = useState({ username: "", password: "", role: "invite", features: { garden: false, air_quality: false, voice_assistant: false } });
  const [passwordDrafts, setPasswordDrafts] = useState({});
  const [voiceState, setVoiceState] = useState("idle");
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const recognitionRef = useRef(null);

  const features = demo
    ? { garden: true, air_quality: true, voice_assistant: true }
    : profile?.features || session.features || { garden: false, air_quality: false, voice_assistant: false };

  const loadProfile = useCallback(async () => {
    if (demo || !token) return;
    try {
      const result = await apiRequest("/api/auth/me", token);
      setProfile(result);
      onProfile?.(result);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    }
  }, [demo, token, onProfile]);

  const loadUsers = useCallback(async () => {
    if (!isAdmin || !token) return;
    try {
      const result = await apiRequest("/api/users", token);
      setUsers(Array.isArray(result) ? result : []);
    } catch (requestError) {
      setError(requestError.message);
    }
  }, [isAdmin, token]);

  useEffect(() => {
    loadProfile();
    loadUsers();
  }, [loadProfile, loadUsers, refreshKey]);

  useEffect(() => () => recognitionRef.current?.abort(), []);

  function updateUser(user, changes) {
    setUsers((current) => current.map((item) => item.id === user.id ? { ...item, ...changes } : item));
  }

  async function saveUser(user) {
    setBusy(`user-${user.id}`);
    setError(""); setNotice("");
    const password = passwordDrafts[user.id]?.trim();
    try {
      const body = { role: user.role, active: user.active, features: user.features };
      if (password) body.password = password;
      const result = await apiRequest(`/api/users/${user.id}`, token, { method: "PATCH", body: JSON.stringify(body) });
      updateUser(user, result);
      setPasswordDrafts((current) => ({ ...current, [user.id]: "" }));
      setNotice(`Compte ${user.username} mis à jour.`);
      if (result.id === session.id || result.username === session.username) await loadProfile();
    } catch (requestError) {
      setError(requestError.message);
      await loadUsers();
    } finally {
      setBusy("");
    }
  }

  async function createUser(event) {
    event.preventDefault();
    setBusy("create-user"); setError(""); setNotice("");
    try {
      await apiRequest("/api/users", token, { method: "POST", body: JSON.stringify(newUser) });
      setNewUser({ username: "", password: "", role: "invite", features: { garden: false, air_quality: false, voice_assistant: false } });
      setNotice("Compte créé. Vous pouvez maintenant ajuster son rôle et ses modules.");
      await loadUsers();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy("");
    }
  }

  async function removeUser(user) {
    if (!window.confirm(`Retirer le compte ${user.username} ? Ses accès seront révoqués, mais son journal sera conservé.`)) return;
    setBusy(`user-${user.id}`); setError("");
    try {
      await apiRequest(`/api/users/${user.id}`, token, { method: "DELETE" });
      setNotice(`Compte ${user.username} retiré et badges révoqués.`);
      await loadUsers();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy("");
    }
  }

  function speak(text) {
    if (typeof window === "undefined" || !window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "fr-FR";
    window.speechSynthesis.speak(utterance);
  }

  async function voiceCommand(transcript) {
    const text = transcript.toLowerCase();
    setVoiceTranscript(transcript);
    let command;
    if (/lumi[èe]re/.test(text)) command = ["led", /désactiv|éteint|off/.test(text) ? "off" : "on"];
    else if (/ventilation|air/.test(text)) command = ["fan", /désactiv|éteint|off/.test(text) ? "off" : "on"];
    else if (/arrosage|jardin|pompe/.test(text)) command = ["pump", /désactiv|éteint|off/.test(text) ? "off" : "on"];
    else if (/porte/.test(text)) command = ["door", /ferm/.test(text) ? "closed" : "open"];
    if (!command) {
      setVoiceState("error");
      speak("Commande non reconnue. Essayez lumière, ventilation, arrosage ou porte.");
      return;
    }
    const [actuator, value] = command;
    const allowed = demo || actuator !== "pump" || features.garden;
    if (!allowed) {
      setVoiceState("error");
      speak("Le module jardin est désactivé pour ce compte.");
      return;
    }
    try {
      const sent = await onCommand?.(actuator, value);
      setVoiceState(sent === false ? "error" : "idle");
      if (sent !== false) speak(`Commande ${actuator} ${value}.`);
    } catch {
      setVoiceState("error");
      setVoiceTranscript("La commande n’a pas pu être envoyée.");
    }
  }

  function startVoice() {
    if (!features.voice_assistant) {
      setVoiceState("error");
      return;
    }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceState("error");
      setVoiceTranscript("La reconnaissance vocale n’est pas disponible dans ce navigateur.");
      return;
    }
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
      setVoiceState("idle");
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "fr-FR";
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onstart = () => setVoiceState("listening");
    recognition.onresult = (event) => voiceCommand(event.results[0][0].transcript);
    recognition.onerror = (event) => {
      setVoiceState("error");
      setVoiceTranscript(event.error === "not-allowed" ? "Autorisez le microphone dans le navigateur." : "La reconnaissance vocale a été interrompue.");
      recognitionRef.current = null;
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setVoiceState((current) => current === "listening" ? "idle" : current);
    };
    recognitionRef.current = recognition;
    try { recognition.start(); } catch {
      recognitionRef.current = null;
      setVoiceState("error");
      setVoiceTranscript("Impossible de démarrer la reconnaissance vocale.");
    }
  }

  const pumpOn = isOn(actuators.pump);
  const airIndex = Number(measurements.gas?.value);
  const airLabel = !Number.isFinite(airIndex) ? "Mesure indisponible" : airIndex >= 60 ? "Alerte air" : airIndex >= 35 ? "Air à surveiller" : "Air sain";

  return (
    <section className="modules-panel" id="modules" aria-label="Modules intelligents">
      <div className="modules-heading">
        <div><p className="eyebrow">EXTENSIONS · OPTIONNELLES</p><h2>Modules intelligents</h2></div>
        <span className="demo-source">{demo ? "SIMULATION LOCALE" : "PERMISSIONS DU COMPTE"}</span>
      </div>
      {error && <p className="modules-error" role="alert">{error}</p>}
      {notice && <p className="modules-notice" role="status">{notice}</p>}
      <div className="module-grid">
        <article className="module-card glass-card">
          <div className="module-card-top"><span className="module-icon garden"><Sprout size={20} /></span><span className={`module-state ${features.garden ? "enabled" : ""}`}>{features.garden ? "ACTIF" : "DÉSACTIVÉ"}</span></div>
          <h3>{MODULE_META.garden.label}</h3><p>{MODULE_META.garden.description}</p>
          <div className="module-reading"><Droplets size={16} /><span>Humidité du sol</span><strong>{features.garden ? reading(measurements, "soil_moisture", "%") : "Non autorisé"}</strong></div>
          <button type="button" className={`module-command ${pumpOn ? "active" : ""}`} disabled={!features.garden} onClick={() => onCommand?.("pump", pumpOn ? "off" : "on")} aria-pressed={pumpOn}>
            <Sprout size={15} />{!features.garden ? "Module non autorisé" : pumpOn ? "Arrêter l’arrosage" : "Lancer l’arrosage"}
          </button>
          {!features.garden && <small>Un administrateur peut activer ce module pour votre compte.</small>}
        </article>

        <article className="module-card glass-card">
          <div className="module-card-top"><span className="module-icon air"><Activity size={20} /></span><span className={`module-state ${features.air_quality ? "enabled" : ""}`}>{features.air_quality ? "ACTIF" : "DÉSACTIVÉ"}</span></div>
          <h3>{MODULE_META.air_quality.label}</h3><p>{MODULE_META.air_quality.description}</p>
          <div className="module-reading"><Wind size={16} /><span>Particules PM2.5</span><strong>{features.air_quality ? reading(measurements, "pm25", "µg/m³") : "Non autorisé"}</strong></div>
          <div className={`air-verdict ${features.air_quality && Number.isFinite(airIndex) && airIndex >= 60 ? "alert" : ""}`}><span className="status-dot" />{features.air_quality ? airLabel : "Module désactivé"}<strong>{features.air_quality && Number.isFinite(airIndex) ? `${Math.round(airIndex)} /100` : "—"}</strong></div>
          <small>{demo ? "Valeurs simulées dans le navigateur, sans MQTT." : measurements.pm25 ? "Mesures transmises par l’ESP32 via MQTT." : "En attente d’une mesure PM2.5 de l’appareil."}</small>
        </article>

        <article className="module-card glass-card voice-module">
          <div className="module-card-top"><span className="module-icon voice"><Mic2 size={20} /></span><span className={`module-state ${features.voice_assistant ? "enabled" : ""}`}>{features.voice_assistant ? "ACTIF" : "DÉSACTIVÉ"}</span></div>
          <h3>{MODULE_META.voice_assistant.label}</h3><p>{MODULE_META.voice_assistant.description}</p>
          <button type="button" className={`voice-button ${voiceState === "listening" ? "listening" : ""}`} disabled={!features.voice_assistant} onClick={startVoice}>
            <Mic2 size={17} />{voiceState === "listening" ? "Écoute en cours · appuyer pour arrêter" : "Dicter une commande"}
          </button>
          <p className="voice-help">Essayez : « allume la lumière », « active l’arrosage » ou « ferme la porte ».</p>
          {voiceTranscript && <p className="voice-transcript" role="status">« {voiceTranscript} »</p>}
          {!features.voice_assistant && <small>Activation requise dans l’administration du compte.</small>}
        </article>
      </div>

      {isAdmin && <section className="user-admin glass-card">
        <button type="button" className="user-admin-toggle" aria-expanded={adminOpen} onClick={() => setAdminOpen((open) => !open)}><UsersRound size={18} /><span><strong>Administration des utilisateurs</strong><small>{users.length} comptes · rôles et modules par utilisateur</small></span><span>{adminOpen ? "−" : "+"}</span></button>
        {adminOpen && <div className="user-admin-body">
          <form className="create-user-form" onSubmit={createUser}>
            <strong>Nouveau compte</strong>
            <label>Identifiant<input required minLength={2} maxLength={40} value={newUser.username} onChange={(event) => setNewUser({ ...newUser, username: event.target.value })} placeholder="ex. claire" /></label>
            <label>Mot de passe temporaire<input required minLength={8} maxLength={100} type="password" value={newUser.password} onChange={(event) => setNewUser({ ...newUser, password: event.target.value })} placeholder="8 caractères minimum" /></label>
            <label>Rôle<select value={newUser.role} onChange={(event) => setNewUser({ ...newUser, role: event.target.value })}><option value="invite">Invité</option><option value="resident">Résident</option><option value="admin">Administrateur</option></select></label>
            <fieldset className="create-user-features"><legend>Modules initiaux</legend>{FEATURE_NAMES.map((name) => <label key={name}><input type="checkbox" checked={newUser.features[name]} onChange={(event) => setNewUser({ ...newUser, features: { ...newUser.features, [name]: event.target.checked } })} />{MODULE_META[name].label}</label>)}</fieldset>
            <button type="submit" disabled={busy === "create-user"}>{busy === "create-user" ? "Création…" : "Créer le compte"}</button>
          </form>
          <div className="user-list">
            {users.map((user) => <details className="user-row" key={user.id}>
              <summary><span className={`user-avatar ${user.active ? "active" : ""}`}>{user.username.slice(0, 1).toUpperCase()}</span><span><strong>{user.username}</strong><small>{ROLE_LABELS[user.role]} · {user.active ? "actif" : "inactif"}</small></span><span className="user-feature-dots">{FEATURE_NAMES.map((name) => <i key={name} className={user.features?.[name] ? "on" : ""} title={MODULE_META[name].label} />)}</span></summary>
              <div className="user-editor">
                <label>Rôle<select value={user.role} onChange={(event) => updateUser(user, { role: event.target.value })}><option value="invite">Invité</option><option value="resident">Résident</option><option value="admin">Administrateur</option></select></label>
                <label className="active-user-check"><input type="checkbox" checked={user.active} onChange={(event) => updateUser(user, { active: event.target.checked })} /> Compte actif</label>
                <fieldset><legend>Modules autorisés</legend>{FEATURE_NAMES.map((name) => <label key={name}><input type="checkbox" checked={Boolean(user.features?.[name])} onChange={(event) => updateUser(user, { features: { ...user.features, [name]: event.target.checked } })} />{MODULE_META[name].label}</label>)}</fieldset>
                <label>Nouveau mot de passe (facultatif)<input type="password" minLength={8} maxLength={100} value={passwordDrafts[user.id] || ""} onChange={(event) => setPasswordDrafts({ ...passwordDrafts, [user.id]: event.target.value })} placeholder="Laisser vide pour conserver" /></label>
                <div className="user-editor-actions"><button type="button" disabled={busy === `user-${user.id}`} onClick={() => saveUser(user)}>{busy === `user-${user.id}` ? "Enregistrement…" : "Enregistrer"}</button><button type="button" className="danger-button" disabled={busy === `user-${user.id}`} onClick={() => removeUser(user)}>Retirer</button></div>
              </div>
            </details>)}
          </div>
        </div>}
      </section>}
    </section>
  );
}
