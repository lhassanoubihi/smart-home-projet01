import React, { useState } from "react";
import { Sparkles } from "lucide-react";
import AssistantPanel from "./AssistantPanel";
import "./legacy-floating-chat.css";

/** Floating entry point for the existing legacy assistant and its permissions. */
export default function LegacyFloatingChat(props) {
  const [open, setOpen] = useState(false);
  if (!props.enabled) return null;
  if (open) {
    return <AssistantPanel {...props} floating onClose={() => setOpen(false)} />;
  }
  return (
    <button type="button" className="legacy-chat-launcher" data-testid="legacy-chat-launcher" onClick={() => setOpen(true)} aria-label="Ouvrir l’assistant IA Smart Home legacy">
      <Sparkles size={18} /><span>AI agent</span><i />
    </button>
  );
}
