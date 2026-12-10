import { GOOGLE_CLIENT, GOOGLE_REGRESO } from "./config.js?v=42";

const ESTADO = "cn_google_estado";
const VOLVER = "cn_google_volver";

export const LOGO_GOOGLE = `<svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.1Z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.8l7.9-6.2Z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.2C6.6 42.6 14.6 48 24 48Z"/></svg>`;

const regreso = () => {
  const u = new URL(GOOGLE_REGRESO, location.href);
  return u.origin + u.pathname;
};

export function dentroDeApp() {
  const ua = navigator.userAgent || "";
  return /Instagram|FBAN|FBAV|FB_IAB|FBIOS|Line\/|TikTok|musical_ly|Bytedance|Snapchat|Twitter|; wv\)/i.test(ua);
}

export function irAGoogle(volverA) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const estado = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  try {
    localStorage.setItem(ESTADO, estado);
    localStorage.setItem(VOLVER, volverA || (location.pathname + location.search));
  } catch { return false; }
  const q = new URLSearchParams({
    client_id: GOOGLE_CLIENT, redirect_uri: regreso(), response_type: "id_token",
    scope: "openid email profile", nonce: estado, state: estado, prompt: "select_account"
  });
  location.assign("https://accounts.google.com/o/oauth2/v2/auth?" + q);
  return true;
}

export const vieneDeGoogle = () => /(?:^#|&)(?:id_token|error)=/.test(location.hash);

function claims(t) {
  try { return JSON.parse(decodeURIComponent(escape(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))))); } catch { return {}; }
}

export function leerRegreso() {
  const h = new URLSearchParams(location.hash.slice(1));
  const idToken = h.get("id_token"), error = h.get("error");
  history.replaceState(null, "", location.pathname + location.search);
  let guardado = null, volver = "";
  try {
    guardado = localStorage.getItem(ESTADO); volver = localStorage.getItem(VOLVER) || "";
    localStorage.removeItem(ESTADO); localStorage.removeItem(VOLVER);
  } catch { guardado = null; }
  if (error || !idToken) return { error: "cancelado", volver };
  if (!guardado || h.get("state") !== guardado || claims(idToken).nonce !== guardado) return { error: "estado", volver };
  return { idToken, volver };
}

export function volverSeguro(volver) {
  if (!volver || !volver.startsWith("/") || volver.startsWith("//")) return "";
  return volver;
}
