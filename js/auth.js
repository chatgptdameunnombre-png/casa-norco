import { db } from "./db.js?v=42";
import { DUENOS, EDAD_MINIMA } from "./config.js?v=42";
import { LOGO_GOOGLE, irAGoogle, dentroDeApp } from "./google.js?v=42";

const OWNER_EMAILS = DUENOS;
const esDueno = u => !!u && OWNER_EMAILS.includes((u.email || "").toLowerCase());
let currentUser = null;

const el = (s, r = document) => r.querySelector(s);

function injectStyles() {
  if (document.getElementById("authCss")) return;
  const st = document.createElement("style");
  st.id = "authCss";
  st.textContent = `
  #authBtn{display:inline-flex;align-items:center;gap:7px;margin-left:24px;padding:8px 14px;border:1px solid #2f2f36;border-radius:999px;background:#17171b;color:#f4f4f5;font-family:var(--mono,monospace);font-size:11px;letter-spacing:.12em;text-transform:uppercase;cursor:pointer;white-space:nowrap;transition:border-color .2s,color .2s}
  #authBtn:hover{border-color:var(--accent,#c6f032);color:var(--accent,#c6f032)}
  #authBtn svg{width:15px;height:15px}
  #navHam{display:none;align-items:center;justify-content:center;margin-left:auto;width:44px;height:40px;border:1px solid #2f2f36;border-radius:10px;background:#17171b;cursor:pointer;color:#f4f4f5;padding:0}
  #navHam span,#navHam span::before,#navHam span::after{display:block;width:18px;height:2px;background:currentColor;border-radius:2px}
  #navHam span{position:relative}
  #navHam span::before,#navHam span::after{content:"";position:absolute;left:0}
  #navHam span::before{top:-6px}#navHam span::after{top:6px}
  #navMenuOv{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:10000;opacity:0;pointer-events:none;transition:opacity .25s}
  #navMenuOv.open{opacity:1;pointer-events:auto}
  #navMenu{position:fixed;top:0;right:0;bottom:0;width:80%;max-width:320px;background:#141416;border-left:1px solid #26262c;z-index:10001;transform:translateX(100%);transition:transform .25s ease;display:flex;flex-direction:column;padding:18px 20px}
  #navMenu.open{transform:none}
  #navMenu .nav-close{align-self:flex-end;font-size:26px;line-height:1;color:#9a9aa2;background:none;border:none;cursor:pointer;margin-bottom:4px}
  #navMenu a,#navMenu button.nav-item{display:block;width:100%;text-align:left;padding:15px 2px;color:#f4f4f5;font-family:var(--mono,monospace);font-size:14px;letter-spacing:.06em;text-transform:uppercase;border:none;background:none;border-bottom:1px solid #1e1e22;cursor:pointer}
  #navMenu a:active,#navMenu a:hover,#navMenu button.nav-item:hover{color:var(--accent,#c6f032)}
  #navMenu .nav-acc{margin-top:auto;border-top:1px solid #26262c;padding-top:8px}
  #navMenu .nav-acc .nav-item{color:var(--accent,#c6f032);font-weight:700}
  @media(max-width:720px){#authBtn{display:none}#navHam{display:inline-flex}}
  #authOv{position:fixed;inset:0;background:rgba(0,0,0,.72);backdrop-filter:blur(3px);z-index:10000;display:flex;align-items:center;justify-content:center;padding:20px}
  #authCard{background:#141416;border:1px solid #26262c;border-radius:18px;max-width:400px;width:100%;padding:26px;font-family:inherit;color:#f4f4f5;max-height:92vh;overflow:auto}
  #authCard h3{margin:0;font-size:20px;font-weight:800}
  .authTabs{display:flex;gap:6px;background:#0e0e11;border:1px solid #26262c;border-radius:12px;padding:4px;margin:16px 0 18px}
  .authTab{flex:1;padding:9px;border:none;border-radius:9px;background:none;color:#9a9aa2;font-weight:700;font-size:13px;cursor:pointer;font-family:inherit}
  .authTab.on{background:#c6f032;color:#0a0a0a}
  .authInp{width:100%;padding:12px 14px;border-radius:11px;border:1px solid #2a2a30;background:#0e0e11;color:#f4f4f5;font-size:16px;outline:none;box-sizing:border-box;margin-bottom:10px;font-family:inherit}
  .authGoogle{display:flex;align-items:center;justify-content:center;gap:12px;width:100%;min-height:54px;border:0;border-radius:14px;background:#fff;color:#1f1f1f;font-family:inherit;font-size:16px;font-weight:800;box-shadow:0 4px 0 #3a3a40;cursor:pointer;margin-top:16px}
  .authGoogle:active:not(:disabled){transform:translateY(4px);box-shadow:none}
  .authGoogle:disabled{opacity:.6;cursor:wait}
  .authOr{display:flex;align-items:center;gap:12px;color:#6b6b73;font-size:13px;font-weight:700;margin:18px 0 4px}
  .authOr::before,.authOr::after{content:"";flex:1;height:1px;background:#26262c}
  .authApp{margin-top:16px;padding:14px;border-radius:12px;background:#0e0e11;border:1px solid #2a2a30;font-size:14px;line-height:1.45;color:#d4d4d8}
  .authApp b{color:#fff}
  .authApp button{margin-top:10px;width:100%;padding:11px;border-radius:10px;border:1px solid #c6f032;background:none;color:#c6f032;font-weight:800;font-size:14px;cursor:pointer;font-family:inherit}
  .authLbl2{display:block;font-size:13px;color:#9a9aa2;margin:2px 0 6px}
  .authPassBox{position:relative}
  .authPassBox .authInp{padding-right:46px}
  .authOjo{position:absolute;right:6px;top:6px;width:36px;height:36px;border:none;background:none;color:#9a9aa2;cursor:pointer;display:flex;align-items:center;justify-content:center}
  .authReglas{list-style:none;margin:-4px 0 10px;padding:0;font-size:13px;color:#6b6b73}
  .authReglas li::before{content:"○ "}
  .authReglas li.ok{color:#c6f032}
  .authReglas li.ok::before{content:"✓ "}
  .authInp:focus{border-color:var(--accent,#c6f032)}
  .authGo{width:100%;background:#c6f032;color:#0a0a0a;border:none;border-radius:12px;padding:14px;font-weight:800;font-size:15px;cursor:pointer;letter-spacing:.3px}
  .authGo:disabled{opacity:.6;cursor:default}
  .authErr{color:#ff6b6b;font-size:12.5px;min-height:16px;margin:2px 0 8px}
  .authMsg{color:#c6f032;font-size:12.5px;min-height:16px;margin:2px 0 8px}
  .authLink{background:none;border:none;color:#9a9aa2;font-size:12.5px;cursor:pointer;text-decoration:underline;padding:0;font-family:inherit}
  .authFoot{text-align:center;margin-top:14px}`;
  document.head.appendChild(st);
}

function icon() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>`;
}

function nombreCorto(u) {
  const base = (u.nombre || u.email || "").trim();
  const first = base.split(/[@\s]/)[0] || "cuenta";
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function injectButton() {
  const host = el(".hdr__in");
  if (!host || document.getElementById("authBtn")) return;
  const b = document.createElement("button");
  b.id = "authBtn";
  b.type = "button";
  host.appendChild(b);
  b.addEventListener("click", () => {
    if (!currentUser) { openModal("login"); return; }
    window.location.href = "cuenta.html";
  });
  updateButton();
}

function updateButton() {
  const b = document.getElementById("authBtn");
  if (b) {
    b.innerHTML = currentUser
      ? `${icon()}<span class="authLbl">Mi cuenta</span>`
      : `${icon()}<span class="authLbl">Entrar</span>`;
  }
  updateMenuAuth();
}

function cerrarMenu() {
  document.getElementById("navMenuOv")?.classList.remove("open");
  document.getElementById("navMenu")?.classList.remove("open");
}

function buildNav() {
  const host = el(".hdr__in");
  if (!host || document.getElementById("navHam")) return;
  const ham = document.createElement("button");
  ham.id = "navHam"; ham.type = "button"; ham.setAttribute("aria-label", "Menú");
  ham.innerHTML = "<span></span>";
  host.appendChild(ham);

  const ov = document.createElement("div"); ov.id = "navMenuOv";
  const panel = document.createElement("aside"); panel.id = "navMenu";
  const links = Array.from(document.querySelectorAll(".hdr .nav a"))
    .map(a => `<a href="${a.getAttribute("href")}">${a.textContent.trim()}</a>`).join("");
  panel.innerHTML = `<button class="nav-close" type="button" aria-label="Cerrar">✕</button>${links}<div class="nav-acc" id="navAcc"></div>`;
  document.body.appendChild(ov);
  document.body.appendChild(panel);

  ham.addEventListener("click", () => { ov.classList.add("open"); panel.classList.add("open"); });
  ov.addEventListener("click", cerrarMenu);
  panel.querySelector(".nav-close").addEventListener("click", cerrarMenu);
  panel.querySelectorAll("a").forEach(a => a.addEventListener("click", cerrarMenu));
  updateMenuAuth();
}

function updateMenuAuth() {
  const acc = document.getElementById("navAcc");
  if (!acc) return;
  acc.innerHTML = "";
  if (!currentUser) {
    const b = document.createElement("button");
    b.className = "nav-item"; b.type = "button"; b.textContent = "Entrar / Crear cuenta";
    b.onclick = () => { cerrarMenu(); openModal("login"); };
    acc.appendChild(b);
  } else {
    const a = document.createElement("a");
    a.href = "cuenta.html"; a.className = "nav-item"; a.textContent = "Mi cuenta";
    acc.appendChild(a);
    const b = document.createElement("button");
    b.className = "nav-item"; b.type = "button"; b.textContent = "Cerrar sesión";
    b.onclick = async () => { cerrarMenu(); await db.logout(); };
    acc.appendChild(b);
  }
}

export function edadDe(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  if (!m) return NaN;
  const hoy = new Date();
  let a = hoy.getFullYear() - Number(m[1]);
  const mes = hoy.getMonth() + 1, dia = hoy.getDate();
  if (mes < Number(m[2]) || (mes === Number(m[2]) && dia < Number(m[3]))) a--;
  return a;
}

const reglas = c => ({ largo: c.length >= 8, letra: /[a-záéíóúñ]/i.test(c), numero: /\d/.test(c) });

const OJO = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const OJO_NO = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.9 9.9 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';

function traducirError(err) {
  const c = err?.code || "";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found"))
    return "Correo o contraseña incorrectos.";
  if (c.includes("email-already-in-use")) return "Ese correo ya tiene una cuenta. Inicia sesión.";
  if (c.includes("weak-password")) return "La contraseña debe tener al menos 8 caracteres, con letra y número.";
  if (c.includes("account-exists-with-different-credential")) return "Ese correo ya tiene cuenta con contraseña. Entra con tu correo y contraseña.";
  if (c.includes("user-disabled")) return "Esta cuenta está desactivada. Escríbenos por WhatsApp.";
  if (c.includes("invalid-email")) return "El correo no es válido.";
  if (c.includes("too-many-requests")) return "Demasiados intentos. Espera un momento.";
  if (c.includes("unauthorized-domain")) return "Dominio no autorizado en Firebase.";
  if (c.includes("network-request-failed")) return "Sin conexión. Revisa tu internet.";
  return "No se pudo completar. Intenta de nuevo.";
}

function openModal(mode, alEntrar, aviso) {
  if (document.getElementById("authOv")) return;
  const app = dentroDeApp();
  const ov = document.createElement("div");
  ov.id = "authOv";
  ov.innerHTML = `
    <div id="authCard">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <h3>Tu cuenta</h3>
        <button id="authX" type="button" aria-label="Cerrar" style="background:none;border:none;color:#9a9aa2;font-size:22px;cursor:pointer;line-height:1">✕</button>
      </div>
      ${aviso ? `<p style="margin:4px 0 14px;padding:11px 13px;border-radius:11px;background:#1f2a0b;border:1px solid #3d4f17;color:#d9f57a;font-size:14px;line-height:1.5">${String(aviso).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))}</p>` : ""}
      ${app
        ? `<div class="authApp">Para entrar con <b>Google</b>, abre esta página en <b>Safari</b> o <b>Chrome</b>: toca los tres puntitos <b>⋯</b> de arriba y elige <b>"Abrir en el navegador"</b>.<button type="button" id="authCopiar">Copiar el link de la página</button></div>`
        : `<button type="button" class="authGoogle" id="authGoogle">${LOGO_GOOGLE}Continuar con Google</button>`}
      <div class="authOr">o con tu correo</div>
      <div class="authTabs">
        <button class="authTab" type="button" data-m="login">Entrar</button>
        <button class="authTab" type="button" data-m="register">Crear cuenta</button>
      </div>
      <p id="authSub" style="margin:-6px 0 14px;font-size:13px;color:#9a9aa2"></p>
      <input id="authEmail" class="authInp" type="email" placeholder="Correo" autocomplete="email" autocapitalize="none" spellcheck="false" inputmode="email">
      <div class="authPassBox">
        <input id="authPass" class="authInp" type="password" placeholder="Contraseña" autocomplete="current-password" autocapitalize="none">
        <button type="button" class="authOjo" id="authOjo" aria-label="Ver contraseña">${OJO}</button>
      </div>
      <ul class="authReglas" id="authReglas">
        <li data-r="largo">8 caracteres o más</li>
        <li data-r="letra">Al menos una letra</li>
        <li data-r="numero">Al menos un número</li>
      </ul>
      <div id="authNacBox">
        <label for="authNac" class="authLbl2">Tu fecha de nacimiento</label>
        <input id="authNac" class="authInp" type="date" max="${new Date().toISOString().slice(0, 10)}">
      </div>
      <div class="authErr" id="authErr" role="alert"></div>
      <div class="authMsg" id="authMsg"></div>
      <button class="authGo" id="authGo" type="button">Entrar</button>
    </div>`;
  document.body.appendChild(ov);
  const q = s => ov.querySelector(s);
  const cerrar = () => ov.remove();
  q("#authX").onclick = cerrar;
  ov.addEventListener("click", e => { if (e.target === ov) cerrar(); });

  q("#authGoogle")?.addEventListener("click", () => {
    const b = q("#authGoogle"); b.disabled = true;
    if (!irAGoogle()) { b.disabled = false; q("#authErr").textContent = "Tu navegador no deja entrar con Google. Usa tu correo."; }
  });
  q("#authCopiar")?.addEventListener("click", async () => {
    const b = q("#authCopiar");
    try { await navigator.clipboard.writeText(location.href); b.textContent = "Link copiado ✓ Pégalo en Safari o Chrome"; }
    catch { b.textContent = location.href; }
  });

  const pass = q("#authPass");
  q("#authOjo").onclick = () => {
    const ver = pass.type === "password";
    pass.type = ver ? "text" : "password";
    q("#authOjo").innerHTML = ver ? OJO_NO : OJO;
  };
  const pintarReglas = () => {
    const r = reglas(pass.value.trim());
    ov.querySelectorAll("#authReglas li").forEach(li => li.classList.toggle("ok", r[li.dataset.r]));
  };
  pass.addEventListener("input", pintarReglas);

  let m = mode;
  const setMode = nuevo => {
    m = nuevo;
    ov.querySelectorAll(".authTab").forEach(t => t.classList.toggle("on", t.dataset.m === m));
    q("#authErr").textContent = ""; q("#authMsg").textContent = "";
    pass.setAttribute("autocomplete", m === "login" ? "current-password" : "new-password");
    q("#authReglas").style.display = m === "register" ? "" : "none";
    q("#authNacBox").style.display = m === "register" ? "" : "none";
    if (m === "login") { q("#authSub").textContent = "Entra para guardar tu dirección y ver tus pedidos."; q("#authGo").textContent = "Entrar"; }
    else { q("#authSub").textContent = `Crea tu cuenta con correo y contraseña. Necesitas tener ${EDAD_MINIMA} años o más.`; q("#authGo").textContent = "Crear cuenta"; }
    pintarReglas();
  };
  ov.querySelectorAll(".authTab").forEach(t => t.onclick = () => setMode(t.dataset.m));
  setMode(mode === "register" ? "register" : "login");

  q("#authGo").onclick = async () => {
    const email = q("#authEmail").value.trim().toLowerCase(), clave = pass.value.trim();
    q("#authErr").textContent = ""; q("#authMsg").textContent = "";
    if (!email || !clave) { q("#authErr").textContent = "Completa correo y contraseña."; return; }
    let nacimiento = "";
    if (m === "register") {
      const r = reglas(clave);
      if (!r.largo || !r.letra || !r.numero) { q("#authErr").textContent = "La contraseña necesita 8 caracteres o más, con letra y número."; return; }
      nacimiento = q("#authNac").value;
      if (!nacimiento) { q("#authErr").textContent = "Pon tu fecha de nacimiento."; return; }
      const anios = edadDe(nacimiento);
      if (!(anios >= 0)) { q("#authErr").textContent = "Revisa tu fecha de nacimiento."; return; }
      if (anios < EDAD_MINIMA) { q("#authErr").textContent = `Para crear tu cuenta necesitas tener ${EDAD_MINIMA} años o más.`; return; }
      if (anios > 110) { q("#authErr").textContent = "Revisa el año de tu fecha de nacimiento."; return; }
    }
    const btn = q("#authGo"); btn.disabled = true; const orig = btn.textContent; btn.textContent = "Un momento…";
    try {
      let cred;
      if (m === "login") {
        cred = await db.login(email, clave);
      } else {
        cred = await db.registrar(email, clave);
        const uid = cred?.user?.uid;
        if (uid) { try { await db.guardarPerfil(uid, { email, nacimiento, creado: new Date().toISOString() }); } catch (_) {} }
        try { await db.mandarVerificacion?.(); } catch (_) {}
      }
      aplicarUsuario(db.usuarioAhora?.() || (cred?.user ? { email: cred.user.email, uid: cred.user.uid } : { email, uid: "" }));
      cerrar();
      if (typeof alEntrar === "function") alEntrar();
    } catch (err) {
      q("#authErr").textContent = traducirError(err);
      btn.disabled = false; btn.textContent = orig;
    }
  };
}

function init() { injectButton(); buildNav(); }
injectStyles();
if (document.querySelector(".hdr__in")) init();
else document.addEventListener("DOMContentLoaded", init);

let ultimoTrack = null;
function aplicarUsuario(u) {
  currentUser = u || null;
  updateButton();
  const clave = u?.uid || "";
  if (clave !== ultimoTrack) { ultimoTrack = clave; import("./track.js?v=42").then(t => t.setCliente(u?.uid || "", u?.email || "")).catch(() => {}); }
}

db.onAuth(u => aplicarUsuario(u));
let vueltas = 0;
const red = setInterval(() => {
  const u = db.usuarioAhora?.();
  if (u && !currentUser) aplicarUsuario(u);
  if (++vueltas >= 8) clearInterval(red);
}, 500);

export { currentUser, openModal as abrirLogin };
