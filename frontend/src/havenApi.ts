import { getHavenDeviceLink } from "./havenNetwork";

export interface HavenSession {
  token: string;
  username: string;
  role: string;
  id?: string;
  house?: string;
  expires_at?: string;
  features?: Record<string, boolean>;
}

export interface HavenChatCommand {
  device_id: string;
  value: string;
  action?: string;
}

export interface HavenChatResponse {
  house: string;
  message: string;
  command: HavenChatCommand | null;
  command_result?: {
    id?: string;
    status?: string;
    transport?: string;
    value?: string;
  } | null;
}

const configuredBaseUrl = (import.meta.env.VITE_HAVEN_API_BASE_URL || "").trim().replace(/\/+$/, "");
// The relative proxy keeps browser code host-independent. A static deployment
// without this proxy simply falls back to the clearly labelled local demo.
const baseUrl = configuredBaseUrl || "/haven-api";
const STORAGE_KEY = "haven-session";
let suppressApiSync = false;

/** Run a local mirror update without emitting a duplicate API command. */
export function runHavenLocalCommand(callback: () => void): void {
  const previous = suppressApiSync;
  suppressApiSync = true;
  try { callback(); } finally { suppressApiSync = previous; }
}

export class HavenApiError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = "HavenApiError";
    this.status = status;
  }
}

export function getHavenSession(): HavenSession | null {
  if (typeof window === "undefined") return null;
  try {
    const value = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null") as HavenSession | null;
    if (!value || typeof value.token !== "string" || !value.token || typeof value.username !== "string") return null;
    return value;
  } catch {
    return null;
  }
}

export function saveHavenSession(session: HavenSession): void {
  if (typeof window === "undefined") return;
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session)); } catch { /* Storage can be unavailable. */ }
}

export function clearHavenSession(): void {
  if (typeof window === "undefined") return;
  try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* Storage can be unavailable. */ }
}

async function responseJson(response: Response): Promise<any> {
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = data && typeof data.detail === "string" ? data.detail : `Haven API error (${response.status})`;
    throw new HavenApiError(detail, response.status);
  }
  return data;
}

function authorization(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

/** Login exclusively against Haven's /api/auth/login, never the legacy API. */
export async function loginHaven(username: string, password: string): Promise<HavenSession> {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  }).catch(() => { throw new HavenApiError("Backend Haven injoignable. Vérifiez le proxy /haven-api."); });
  const data = await responseJson(response) as HavenSession;
  if (!data?.token) throw new HavenApiError("Le backend Haven n’a pas retourné de jeton.");
  const session: HavenSession = { ...data, username: data.username || username, house: "haven" };
  saveHavenSession(session);
  return session;
}

export async function fetchHavenMe(token: string): Promise<HavenSession> {
  const response = await fetch(`${baseUrl}/api/auth/me`, { headers: authorization(token) })
    .catch(() => { throw new HavenApiError("Backend Haven injoignable."); });
  return responseJson(response) as Promise<HavenSession>;
}

export async function logoutHaven(token: string): Promise<void> {
  const response = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: authorization(token),
  }).catch(() => { throw new HavenApiError("Backend Haven injoignable."); });
  await responseJson(response);
}

export async function fetchHavenState(token: string): Promise<Record<string, any>> {
  const response = await fetch(`${baseUrl}/api/haven/state`, { headers: authorization(token) })
    .catch(() => { throw new HavenApiError("Backend Haven injoignable."); });
  return responseJson(response) as Promise<Record<string, any>>;
}

export async function sendHavenChat(message: string, token: string): Promise<HavenChatResponse> {
  const response = await fetch(`${baseUrl}/api/haven/assistant/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authorization(token) },
    body: JSON.stringify({ message }),
  }).catch(() => { throw new HavenApiError("Backend Haven injoignable."); });
  return responseJson(response) as Promise<HavenChatResponse>;
}

/** Optional Haven backend transport. Local demo mode never needs a token/request. */
export function sendHavenDeviceCommand(
  deviceId: string,
  value: string,
  token = getHavenSession()?.token,
): Promise<boolean> {
  const link = getHavenDeviceLink(deviceId);
  if (suppressApiSync || !link || !baseUrl || !token || typeof window === "undefined") return Promise.resolve(false);
  return fetch(`${baseUrl}/api/haven/devices/${encodeURIComponent(deviceId)}/command`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authorization(token) },
    body: JSON.stringify({ value }),
  }).then((response) => response.ok).catch(() => false);
}
