import React, { useCallback, useEffect, useRef, useState } from "react";
import { Mic2, Send, Sparkles, Volume2, VolumeX } from "lucide-react";
import { apiRequest } from "./api";
import {
  ASSISTANT_COMMANDS,
  ASSISTANT_INFO_QUESTIONS,
  ASSISTANT_SCENARIOS,
  localAssistantResponse,
} from "./assistant";
import { DEMO_SCENARIOS } from "./demo";
import "./assistant.css";

const LOCAL_CATALOG = {
  commands: ASSISTANT_COMMANDS,
  scenarios: ASSISTANT_SCENARIOS,
  info_questions: ASSISTANT_INFO_QUESTIONS,
  gemini_configured: false,
  model: "local",
};

function welcome(demo) {
  return {
    id: "welcome",
    role: "assistant",
    text: demo
      ? "Bonjour ! Je suis l’assistant de démonstration. Je peux commander le simulateur et répondre avec ses données simulées."
      : "Bonjour ! Je peux commander la maison par texte ou voix et répondre avec les mesures disponibles.",
  };
}

function shortReading(measurements, name, unit = "") {
  const item = measurements?.[name];
  if (!item || item.value === null || item.value === undefined || item.value === "") return "—";
  if (item.unit === "bool" || name === "door_open" || name === "presence") {
    if (typeof item.value === "string" && ["true", "yes", "oui", "open", "opened"].includes(item.value.toLowerCase())) return "Oui";
    if (typeof item.value === "string" && ["false", "no", "non", "closed", "close"].includes(item.value.toLowerCase())) return "Non";
    const numeric = Number(item.value);
    if (!Number.isFinite(numeric)) return "—";
    return numeric !== 0 ? "Oui" : "Non";
  }
  const value = Number(item.value);
  if (!Number.isFinite(value)) return String(item.value);
  const formatted = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return `${formatted} ${item.unit || unit}`.trim();
}

function catalogFromResponse(result) {
  if (!result) return LOCAL_CATALOG;
  if (Array.isArray(result.commands)) return result;
  if (result.commands && Array.isArray(result.commands.commands)) return result.commands;
  return result;
}

export default function AssistantPanel({
  session,
  token,
  device = {},
  measurements = {},
  actuators = {},
  enabled = true,
  onCommand,
  onScenario,
}) {
  const demo = Boolean(session?.demo);
  const [messages, setMessages] = useState(() => [welcome(demo)]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [voiceState, setVoiceState] = useState("idle");
  const [catalog, setCatalog] = useState(LOCAL_CATALOG);
  const [provider, setProvider] = useState(demo ? "local" : "unknown");
  const [speechEnabled, setSpeechEnabled] = useState(true);
  const [catalogOpen, setCatalogOpen] = useState(true);
  const recognitionRef = useRef(null);
  const busyRef = useRef(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    setMessages([welcome(demo)]);
    setInput("");
    setError("");
    setProvider(demo ? "local" : "unknown");
  }, [demo, token]);

  useEffect(() => {
    let active = true;
    if (demo || !token || !enabled) {
      setCatalog(LOCAL_CATALOG);
      return () => { active = false; };
    }
    apiRequest("/api/assistant/commands", token)
      .then((result) => {
        if (active) {
          setCatalog(catalogFromResponse(result));
          setProvider(result.gemini_configured ? "gemini" : "local");
        }
      })
      .catch(() => {
        // Le catalogue local reste lisible ; les actions sont toujours
        // autorisées par le serveur lors de l'envoi.
        if (active) setProvider("local");
      });
    return () => { active = false; };
  }, [demo, token, enabled]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, busy]);

  useEffect(() => () => {
    recognitionRef.current?.abort();
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  }, []);

  function speak(text) {
    if (!speechEnabled || typeof window === "undefined" || !window.speechSynthesis
      || typeof SpeechSynthesisUtterance === "undefined") return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "fr-FR";
    utterance.rate = 1;
    window.speechSynthesis.speak(utterance);
  }

  const submitMessage = useCallback(async (rawMessage) => {
    const message = String(rawMessage || "").trim();
    if (!message || busyRef.current || !enabled) return;
    if (message.length > 1000) {
      setError("Le message est limité à 1000 caractères.");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError("");
    setInput("");
    setMessages((current) => [...current, { id: `user-${Date.now()}`, role: "user", text: message }]);
    const house = { device, measurements, actuators };
    let response;
    try {
      response = demo
        ? localAssistantResponse(message, house, { demo: true })
        : await apiRequest("/api/assistant/chat", token, {
          method: "POST",
          body: JSON.stringify({ message }),
        });
    } catch (requestError) {
      const text = requestError.message || "L’assistant n’a pas pu répondre.";
      setError(text);
      setMessages((current) => [...current, { id: `error-${Date.now()}`, role: "assistant", text, error: true }]);
      setBusy(false);
      busyRef.current = false;
      speak(text);
      return;
    }

    response ||= {};
    if (response.error) {
      setError(response.reply);
      setMessages((current) => [...current, { id: `error-${Date.now()}`, role: "assistant", text: response.reply, error: true }]);
      setBusy(false);
      busyRef.current = false;
      speak(response.reply);
      return;
    }

    const actions = response.actions || (response.action ? [response.action] : []);
    let reply = response.reply || "Réponse reçue.";
    let sent = 0;
    try {
      for (const item of actions) {
        if (item.type === "scenario") {
          const scenario = DEMO_SCENARIOS.find((candidate) => candidate.id === item.id);
          if (!scenario || (!demo && scenario.demoOnly)) throw new Error("Ce scénario n’est pas disponible.");
          if (!onScenario) throw new Error("Le scénario ne peut pas être envoyé.");
          const result = await onScenario(scenario);
          if (result === false) throw new Error("Le scénario n’a pas pu être envoyé.");
        } else {
          if (!onCommand) throw new Error("La commande ne peut pas être envoyée.");
          const result = await onCommand(item.actuator, item.value);
          if (result === false) throw new Error(`La commande ${item.actuator} n’a pas pu être envoyée.`);
        }
        sent += 1;
      }
      if (actions.length) {
        reply += demo
          ? " Simulation locale : le jumeau et le simulateur ont été mis à jour."
          : " Commande envoyée à l’API ; en attente de la confirmation MQTT de l’ESP32.";
      }
    } catch (actionError) {
      reply = sent > 0
        ? `${reply} ${sent} commande(s) ont été envoyées, mais une étape a échoué.`
        : `${reply} La commande n’a pas été envoyée : ${actionError.message}`;
      setError(actionError.message);
    }

    if (response.commands) setCatalog(catalogFromResponse(response.commands));
    setMessages((current) => [...current, {
      id: `assistant-${Date.now()}`,
      role: "assistant",
      text: reply,
      provider: response.provider,
      fallback: response.fallback,
    }]);
    if (demo || response.provider === "gemini") setProvider(demo ? "local" : "gemini");
    else if (response.fallback && !catalog.gemini_configured) setProvider("local");
    setBusy(false);
    busyRef.current = false;
    speak(reply);
  }, [actuators, catalog, demo, device, enabled, measurements, onCommand, onScenario, speak, speechEnabled, token]);

  // La référence de fonction est nécessaire pour que la reconnaissance vocale
  // conserve le dernier état du chat sans redémarrer le microphone.
  const submitRef = useRef(submitMessage);
  submitRef.current = submitMessage;

  function startVoice() {
    if (!enabled || busyRef.current) return;
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setError("La reconnaissance vocale n’est pas disponible dans ce navigateur. Vous pouvez utiliser le champ texte.");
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
    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      recognitionRef.current = null;
      setVoiceState("idle");
      void submitRef.current(transcript);
    };
    recognition.onerror = (event) => {
      recognitionRef.current = null;
      setVoiceState("error");
      setError(event.error === "not-allowed"
        ? "Autorisez le microphone dans le navigateur."
        : "La reconnaissance vocale a été interrompue. Réessayez ou utilisez le texte.");
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setVoiceState((current) => current === "listening" ? "idle" : current);
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setVoiceState("error");
      setError("Impossible de démarrer la reconnaissance vocale.");
    }
  }

  const commands = catalog.commands || ASSISTANT_COMMANDS;
  const scenarios = catalog.scenarios || ASSISTANT_SCENARIOS;
  const infoQuestions = catalog.info_questions || ASSISTANT_INFO_QUESTIONS;
  const providerLabel = demo
    ? "SIMULATION LOCALE"
    : provider === "gemini"
      ? "GEMINI CONFIGURÉ"
      : provider === "local"
        ? "RÉPONSES LOCALES"
        : "CONNEXION API";

  return (
    <article className="module-card glass-card voice-module assistant-module">
      <div className="module-card-top">
        <span className="module-icon voice"><Mic2 size={20} /></span>
        <span className={`module-state ${enabled ? "enabled" : ""}`}>{enabled ? "ACTIF" : "DÉSACTIVÉ"}</span>
      </div>
      <div className="assistant-title-row">
        <div><h3>Assistant IA · texte et voix</h3><p>Commandez la villa ou demandez son état actuel.</p></div>
        <span className="assistant-provider">{providerLabel}</span>
      </div>
      <div className="assistant-house-snapshot" aria-label="État actuel de la maison">
        <span>Température <strong>{shortReading(measurements, "temperature", "°C")}</strong></span>
        <span>Humidité <strong>{shortReading(measurements, "humidity", "%")}</strong></span>
        <span>Porte <strong>{shortReading(measurements, "door_open")}</strong></span>
        <span>Mode <strong>{device.state?.mode || "—"}</strong></span>
      </div>

      <div className="assistant-chat" role="log" aria-live="polite" aria-label="Conversation avec l’assistant">
        {messages.map((message) => (
          <div key={message.id} className={`assistant-message ${message.role} ${message.error ? "error" : ""}`}>
            <span>{message.role === "user" ? "Vous" : "Assistant"}</span>
            <p>{message.text}</p>
            {message.fallback && <small>Réponse locale, sans appel Gemini.</small>}
          </div>
        ))}
        {busy && <div className="assistant-thinking" role="status"><Sparkles size={14} /> L’assistant analyse la demande…</div>}
        <div ref={messagesEndRef} />
      </div>

      <form className="assistant-form" onSubmit={(event) => { event.preventDefault(); void submitMessage(input); }}>
        <label className="sr-only" htmlFor="assistant-message">Message pour l’assistant</label>
        <input
          id="assistant-message"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ex. Ouvre la porte, ou quelle est la température ?"
          maxLength={1000}
          disabled={!enabled || busy}
          autoComplete="off"
        />
        <button type="submit" disabled={!enabled || busy || !input.trim()} aria-label="Envoyer le message"><Send size={16} /><span>Envoyer</span></button>
      </form>
      <div className="assistant-voice-row">
        <button type="button" className={`voice-button ${voiceState === "listening" ? "listening" : ""}`} disabled={!enabled || busy} onClick={startVoice} aria-pressed={voiceState === "listening"}>
          <Mic2 size={17} />{voiceState === "listening" ? "Écoute en cours · appuyer pour arrêter" : "Dicter une commande"}
        </button>
        <button type="button" className="assistant-speech-toggle" onClick={() => setSpeechEnabled((current) => !current)} aria-pressed={speechEnabled} title={speechEnabled ? "Désactiver la synthèse vocale" : "Activer la synthèse vocale"}>
          {speechEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}<span>{speechEnabled ? "Voix activée" : "Voix coupée"}</span>
        </button>
      </div>
      {error && <p className="assistant-error" role="alert">{error}</p>}
      {!enabled && <small className="assistant-disabled-note">Activation du module Assistant vocal requise dans l’administration du compte.</small>}
      <p className="voice-help">La voix utilise la reconnaissance du navigateur. En démo, aucune commande MQTT n’est envoyée.</p>

      <details className="assistant-catalog" open={catalogOpen} onToggle={(event) => setCatalogOpen(event.currentTarget.open)}>
        <summary><span>Commandes disponibles · catalogue exhaustif</span><b>{commands.length} actions</b></summary>
        <div className="assistant-catalog-body">
          <div className="assistant-command-list">
            {commands.map((item) => (
              <div className={`assistant-command ${item.allowed === false ? "denied" : ""}`} key={`${item.actuator}-${item.value}`}>
                <strong>{item.label}</strong><code>« {item.example} »</code>
                {item.feature && <small>Module {item.feature}</small>}
                {item.allowed === false && <small>Non autorisé pour ce compte</small>}
              </div>
            ))}
          </div>
          <div className="assistant-catalog-group">
            <strong>Scénarios</strong>
            {scenarios.map((item) => <div className={item.allowed === false ? "denied" : ""} key={item.id}><span>{item.label}</span><code>« {item.example} »</code>{item.demo_only && <small>Démo uniquement</small>}{item.allowed === false && <small>Non autorisé pour ce compte</small>}</div>)}
          </div>
          <div className="assistant-catalog-group">
            <strong>Questions d’état</strong>
            {infoQuestions.map((question) => <div key={question}>« {question} »</div>)}
          </div>
        </div>
      </details>
    </article>
  );
}
