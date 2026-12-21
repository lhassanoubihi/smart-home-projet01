import { useEffect, useRef, useState, type FormEvent } from "react";
import { Sparkles, X } from "lucide-react";
import {
  HavenApiError,
  sendHavenChat,
  type HavenChatCommand,
  type HavenSession,
} from "../havenApi";
import { answerLocalHaven, applyHavenChatCommand } from "../havenChat";
import { useHome } from "../store";

interface HavenChatProps {
  session: HavenSession | null;
  onSessionExpired?: () => void;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

const WELCOME: ChatMessage = {
  id: "haven-welcome",
  role: "assistant",
  text: "Bonjour ! Je suis l’assistant Haven. Je peux vous donner l’état de la maison ou exécuter une commande.",
};

export default function HavenChat({ session, onSessionExpired }: HavenChatProps) {
  const [open, setOpen] = useState(() => typeof window === "undefined" || window.innerWidth > 640);
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, sending, open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const text = input.trim();
    if (!text || sending) return;
    const userMessage: ChatMessage = { id: `user-${Date.now()}`, role: "user", text };
    setMessages((current) => [...current, userMessage]);
    setInput("");
    setError("");
    setSending(true);
    try {
      let reply: { message: string; command: HavenChatCommand | null };
      if (session?.token) {
        const response = await sendHavenChat(text, session.token);
        reply = { message: response.message, command: response.command };
        // The Haven backend has already executed this command. Mirror it locally
        // without emitting a second command through the store subscription.
        if (response.command) applyHavenChatCommand(response.command, false);
      } else {
        reply = answerLocalHaven(text, useHome.getState());
        if (reply.command) applyHavenChatCommand(reply.command, false);
      }
      setMessages((current) => [...current, {
        id: `assistant-${Date.now()}`,
        role: "assistant",
        text: reply.message,
      }]);
    } catch (cause) {
      if (cause instanceof HavenApiError && cause.status === 401) onSessionExpired?.();
      setError(cause instanceof Error ? cause.message : "L’assistant Haven est indisponible.");
    } finally {
      setSending(false);
    }
  }

  if (!open) {
    return <button type="button" className="haven-chat-launcher" data-testid="haven-chat-launcher" onClick={() => setOpen(true)} aria-label="Ouvrir l’assistant IA Haven"><Sparkles size={18} /><span>AI agent</span><i /></button>;
  }

  return (
    <section className={`haven-chat-panel${expanded ? " expanded" : ""}`} data-testid="haven-ai-chat" role="dialog" aria-label="Assistant IA Haven">
      <header className="haven-chat-header">
        <div className="haven-chat-title"><span className="haven-chat-bot"><Sparkles size={15} /></span><strong>AI agent</strong><i /></div>
        <div className="haven-chat-header-actions">
          <button type="button" onClick={() => { setMessages([WELCOME]); setError(""); }} title="Réinitialiser la conversation" aria-label="Réinitialiser la conversation">···</button>
          <button type="button" onClick={() => setExpanded((value) => !value)} title={expanded ? "Réduire le chat" : "Agrandir le chat"} aria-label={expanded ? "Réduire le chat" : "Agrandir le chat"}>↗</button>
          <button type="button" onClick={() => setOpen(false)} title="Fermer le chat" aria-label="Fermer le chat"><X size={16} /></button>
        </div>
      </header>
      <div className="haven-chat-context"><span className={session ? "api" : "demo"}><i />{session ? "API Haven · admin" : "Démo locale · réponses simulées"}</span></div>
      <div className="haven-chat-messages" aria-live="polite">
        {messages.map((message) => message.role === "user" ? (
          <div className="haven-chat-user-row" key={message.id}>
            <div className="haven-chat-bubble user">{message.text}</div>
            <span className="haven-chat-user-avatar">AM</span>
          </div>
        ) : (
          <div className="haven-chat-assistant-row" key={message.id}>
            <span className="haven-chat-assistant-avatar"><Sparkles size={14} /></span>
            <div><div className="haven-chat-bubble assistant">{message.text}</div><small>✦ Répondu par IA</small></div>
          </div>
        ))}
        {sending && <div className="haven-chat-thinking"><span /><span /><span /> Haven réfléchit…</div>}
        <div ref={endRef} />
      </div>
      {error && <p className="haven-chat-error" role="alert">{error}</p>}
      <form className="haven-chat-composer" onSubmit={submit}>
        <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Écrivez votre message…" aria-label="Message pour l’assistant Haven" disabled={sending} />
        <button type="submit" disabled={!input.trim() || sending} aria-label="Envoyer le message">→</button>
      </form>
    </section>
  );
}
