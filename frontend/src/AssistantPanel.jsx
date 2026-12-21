import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Command, Lightbulb, Mic2, Send, Sparkles, Volume2, VolumeX } from "lucide-react";
import { apiRequest } from "./api";
import {
  ALL_ASSISTANT_COMMANDS,
  ASSISTANT_COMMANDS,
  ASSISTANT_INFO_QUESTIONS,
  ASSISTANT_SCENARIOS,
  findAssistantScenario,
  localAssistantResponse,
  scenarioIsDemoOnly,
} from "./assistant";
import { LIGHT_ROOMS, getRoomLightState, isLightOn } from "./lighting";
import { DEMO_SCENARIOS } from "./demo";
import "./assistant.css";

const LOCAL_CATALOG = {
  commands: ALL_ASSISTANT_COMMANDS,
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
  floating = false,
  onClose,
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
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const recognitionRef = useRef(null);
  const busyRef = useRef(false);
  const chatRef = useRef(null);
  const floatingChatRef = useRef(null);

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
    // Keep chat updates inside the conversation instead of scrolling the
    // surrounding dashboard or the Haven hardware panel.
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
    if (floatingChatRef.current) floatingChatRef.current.scrollTop = floatingChatRef.current.scrollHeight;
  }, [messages, busy, floating]);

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
          // Le catalogue API est prioritaire : ses commandes sont celles que le
          // serveur a autorisées. Les catalogues locaux servent uniquement au
          // fallback et à la démonstration.
          const scenario = findAssistantScenario(item.id, catalog.scenarios, DEMO_SCENARIOS, ASSISTANT_SCENARIOS);
          if (!scenario || (!demo && scenarioIsDemoOnly(scenario)) || scenario.allowed === false) {
            throw new Error("Ce scénario n’est pas disponible pour ce compte.");
          }
          if (!onScenario) throw new Error("Le scénario ne peut pas être envoyé.");
          const result = await onScenario(scenario);
          if (result === false || result?.ok === false) {
            const failure = new Error("Le scénario n’a pas pu être entièrement envoyé.");
            failure.sent = Number.isInteger(result?.sent) ? result.sent : 0;
            throw failure;
          }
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
      const partialSent = Number.isInteger(actionError.sent) ? actionError.sent : 0;
      const totalSent = sent + partialSent;
      reply = totalSent > 0
        ? `${reply} ${totalSent} commande(s) acceptée(s) par l’API, mais une étape a échoué. Vérifiez l’état de la maison.`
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
  const legacyOn = isLightOn(actuators.led);
  const roomStates = Object.fromEntries(LIGHT_ROOMS.map((room) => [
    room.id, getRoomLightState(actuators, room.id, legacyOn),
  ]));
  const findCommand = (actuator, value) => commands.find((item) => item.actuator === actuator && item.value === value)
    || ALL_ASSISTANT_COMMANDS.find((item) => item.actuator === actuator && item.value === value);
  const quickActions = [
    ["fan", "on"], ["door", "open"], ["mode", "auto"], ["pump", "on"],
  ].map(([actuator, value]) => findCommand(actuator, value)).filter(Boolean);

  function runAction(item) {
    if (!item || item.allowed === false || !enabled || busy) return;
    void submitMessage(item.example);
  }

  if (floating) {
    return (
      <section className={`legacy-floating-chat${expanded ? " expanded" : ""}`} data-testid="legacy-ai-chat" role="dialog" aria-label="Assistant IA Smart Home legacy">
        <header className="legacy-floating-header">
          <div className="legacy-floating-brand">
            <span className="legacy-floating-bot"><Sparkles size={16} /></span>
            <div><strong>AI agent</strong><small>Assistant de la villa</small></div>
            <i />
          </div>
          <div className="legacy-floating-actions">
            <button type="button" onClick={() => { setMessages([welcome(demo)]); setInput(""); setError(""); }} title="Réinitialiser la conversation" aria-label="Réinitialiser la conversation legacy">···</button>
            <button type="button" onClick={() => setExpanded((value) => !value)} title={expanded ? "Réduire le chat" : "Agrandir le chat"} aria-label={expanded ? "Réduire le chat legacy" : "Agrandir le chat legacy"}>{expanded ? "↙" : "↗"}</button>
            <button type="button" onClick={() => onClose?.()} title="Fermer le chat" aria-label="Fermer le chat legacy">×</button>
          </div>
        </header>
        <div className="legacy-floating-context"><span className={demo ? "demo" : "api"}><i />{providerLabel}</span></div>
        <div className="legacy-floating-messages" ref={floatingChatRef} role="log" aria-live="polite" aria-label="Conversation flottante legacy">
          {messages.map((message) => (
            <div key={message.id} className={`assistant-message ${message.role} ${message.error ? "error" : ""}`}>
              <span>{message.role === "user" ? "Vous" : "Assistant"}</span>
              <p>{message.text}</p>
              {message.fallback && <small>Réponse locale, sans appel Gemini.</small>}
            </div>
          ))}
          {busy && <div className="assistant-thinking" role="status"><Sparkles size={14} /> L’assistant analyse la demande…</div>}
        </div>
        {error && <p className="assistant-error" role="alert">{error}</p>}
        {!enabled && <small className="assistant-disabled-note">Activation du module Assistant vocal requise dans l’administration du compte.</small>}
        <form className="assistant-form legacy-floating-form" onSubmit={(event) => { event.preventDefault(); void submitMessage(input); }}>
          <label className="sr-only" htmlFor="legacy-floating-message">Message pour l’assistant legacy</label>
          <input
            id="legacy-floating-message"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Ex. Allume la cuisine, ou quelle est la température ?"
            maxLength={1000}
            disabled={!enabled || busy}
            autoComplete="off"
          />
          <button type="submit" disabled={!enabled || busy || !input.trim()} aria-label="Envoyer le message legacy"><Send size={16} /><span>Envoyer</span></button>
        </form>
      </section>
    );
  }

  return (
    <article className="module-card glass-card voice-module assistant-module">
      <header className="assistant-header">
        <div className="assistant-brand">
          <span className="assistant-logo" aria-hidden="true">
            <svg viewBox="0 0 48 48" role="img">
              <defs><linearGradient id="assistant-logo-gradient" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8b6bb1" /><stop offset="1" stopColor="#4b9b72" /></linearGradient></defs>
              <rect x="1" y="1" width="46" height="46" rx="14" fill="url(#assistant-logo-gradient)" />
              <path d="M12 23.5 24 13l12 10.5V36a2 2 0 0 1-2 2H14a2 2 0 0 1-2-2Z" fill="none" stroke="white" strokeWidth="2.4" strokeLinejoin="round" />
              <path d="M19 38V27h10v11M17 23h14" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" />
              <circle cx="24" cy="20" r="2.2" fill="#fff7cf" />
            </svg>
          </span>
          <div><p className="eyebrow">ASSISTANT DE LA VILLA</p><h3>Votre maison, à votre voix.</h3><p>Texte, voix ou touche : les commandes sont à portée de main.</p></div>
        </div>
        <span className={`assistant-provider ${enabled ? "online" : ""}`}><i />{providerLabel}</span>
      </header>

      <div className="assistant-layout">
        <section className="assistant-conversation" aria-label="Conversation avec l’assistant">
          <div className="assistant-house-snapshot" aria-label="État actuel de la maison">
            <span>Température <strong>{shortReading(measurements, "temperature", "°C")}</strong></span>
            <span>Humidité <strong>{shortReading(measurements, "humidity", "%")}</strong></span>
            <span>Porte <strong>{shortReading(measurements, "door_open")}</strong></span>
            <span>Mode <strong>{device.state?.mode || "—"}</strong></span>
          </div>

          <div className="assistant-chat" ref={chatRef} role="log" aria-live="polite" aria-label="Conversation avec l’assistant">
            {messages.map((message) => (
              <div key={message.id} className={`assistant-message ${message.role} ${message.error ? "error" : ""}`}>
                <span>{message.role === "user" ? "Vous" : "Assistant"}</span>
                <p>{message.text}</p>
                {message.fallback && <small>Réponse locale, sans appel Gemini.</small>}
              </div>
            ))}
            {busy && <div className="assistant-thinking" role="status"><Sparkles size={14} /> L’assistant analyse la demande…</div>}
          </div>

          <form className="assistant-form" onSubmit={(event) => { event.preventDefault(); void submitMessage(input); }}>
            <label className="sr-only" htmlFor="assistant-message">Message pour l’assistant</label>
            <input
              id="assistant-message"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ex. Allume la cuisine, ou quelle est la température ?"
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
        </section>

        <aside className="assistant-actions" aria-label="Commandes cliquables">
          <div className="assistant-action-heading"><span><Command size={14} /> ACTIONS RAPIDES</span><small>Cliquez pour exécuter</small></div>
          <div className="assistant-quick-grid">
            {quickActions.map((item) => (
              <button type="button" key={`${item.actuator}-${item.value}`} className={item.allowed === false ? "denied" : ""} disabled={!enabled || busy || item.allowed === false} onClick={() => runAction(item)} title={item.example}>
                <span>{item.label}</span><small>« {item.example} »</small>
              </button>
            ))}
          </div>

          <div className="assistant-action-heading room-heading"><span><Lightbulb size={14} /> LUMIÈRES PAR PIÈCE</span><small>{Object.values(roomStates).filter(Boolean).length}/10 allumées</small></div>
          <div className="assistant-room-grid">
            {LIGHT_ROOMS.map((room) => {
              const active = roomStates[room.id];
              const value = active ? "off" : "on";
              const item = findCommand(room.actuator, value);
              return (
                <button
                  type="button"
                  key={room.actuator}
                  className={`${active ? "active" : ""} ${item?.allowed === false ? "denied" : ""}`}
                  disabled={!enabled || busy || item?.allowed === false}
                  aria-pressed={active}
                  aria-label={`${active ? "Éteindre" : "Allumer"} la lumière ${room.phrase}`}
                  onClick={() => runAction(item)}
                  title={item?.example}
                >
                  <Lightbulb size={13} /><span>{room.label}</span><b>{active ? "ON" : "OFF"}</b>
                </button>
              );
            })}
          </div>

          <div className="assistant-action-heading"><span><Sparkles size={14} /> SCÉNARIOS</span></div>
          <div className="assistant-scenario-list">
            {scenarios.map((item) => (
              <button type="button" key={item.id} className={item.allowed === false ? "denied" : ""} disabled={!enabled || busy || item.allowed === false} onClick={() => runAction(item)}>
                <span>{item.label}</span><small>{item.demo_only ? "Démo uniquement" : item.example}</small>
              </button>
            ))}
          </div>

          <div className="assistant-action-heading"><span>QUESTIONS D’ÉTAT</span></div>
          <div className="assistant-question-list">
            {infoQuestions.map((question) => <button type="button" key={question} disabled={!enabled || busy} onClick={() => void submitMessage(question)}>{question}<span>→</span></button>)}
          </div>

          <details className="assistant-catalog" open={catalogOpen} onToggle={(event) => setCatalogOpen(event.currentTarget.open)}>
            <summary><span><ChevronDown size={14} /> Catalogue complet</span><b>{commands.length} actions</b></summary>
            <div className="assistant-catalog-body">
              <div className="assistant-command-list">
                {commands.map((item) => (
                  <button type="button" className={`assistant-command ${item.allowed === false ? "denied" : ""}`} key={`${item.actuator}-${item.value}`} disabled={!enabled || busy || item.allowed === false} onClick={() => runAction(item)}>
                    <strong>{item.label}</strong><code>« {item.example} »</code>
                    {item.feature && <small>Module {item.feature}</small>}
                    {item.allowed === false && <small>Non autorisé pour ce compte</small>}
                  </button>
                ))}
              </div>
            </div>
          </details>
          <p className="assistant-action-note">Les boutons envoient la même commande que le texte. Les droits du compte restent vérifiés par le serveur.</p>
        </aside>
      </div>
      <p className="voice-help">La voix utilise la reconnaissance du navigateur. En démo, aucune commande MQTT n’est envoyée.</p>
    </article>
  );
}
