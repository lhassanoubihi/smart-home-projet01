import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/manrope";
import "@fontsource/instrument-serif";
import "./index.css";
import "./haven-auth-chat.css";
import App from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("Haven root element is missing");

createRoot(root).render(<StrictMode><App /></StrictMode>);
