import { NEGOCIO } from "./config.js?v=41";
import { escH as esc } from "./catalogo.js?v=41";

const dbListo = import("./db.js?v=41").then(m => m.db);
const $ = s => document.querySelector(s);

const u = new URLSearchParams(location.search);
const estado = u.get("collection_status") || u.get("status") || "";
let ultimo = null;
try { ultimo = JSON.parse(localStorage.getItem("cn_ultimo_pedido") || "null"); } catch { }
const limpio = x => (x && x !== "null" ? x : "");
const ref = limpio(u.get("external_reference")) || limpio(u.get("ref"));
const datos = ultimo && ultimo.ref === ref ? ultimo : null;

const aprobado = estado === "approved";
const pendienteMP = ["pending", "in_process"].includes(estado);
const fallo = !aprobado && !pendienteMP;

if (aprobado && datos) { try { localStorage.removeItem("bici_cart"); } catch { } }

let confirmado = false;
let vuelta = 0;

async function confirmar(db, user) {
  const mia = ++vuelta;
  if (!user || !user.uid || !ref || fallo) return;
  for (let i = 0; i < 6 && !confirmado; i++) {
    const ventas = await db.misCompras(user.uid).catch(() => []);
    if (mia !== vuelta) return;
    confirmado = ventas.some(v => (v.folio === ref || v.ref === ref) && ["pagada", "entregada"].includes(v.estado));
    if (confirmado) { pintar(user); return; }
    await new Promise(r => setTimeout(r, 3000));
  }
}

function pintar(user) {
  const cont = $("#pedido");
  if (!cont) return;
  const enRevision = !confirmado;
  const tel = "tel:+52" + NEGOCIO.telefono.replace(/\D/g, "");

  if (!ref || fallo) {
    cont.innerHTML = `
      <div class="pd-caja">
        <div class="pd-icono pd-icono--mal">✕</div>
        <h1 class="pd-titulo">${ref ? "No se completó el pago" : "No encontramos tu pedido"}</h1>
        <p class="pd-sub">${ref
          ? "No se te cobró nada. Tu carrito sigue guardado para que lo intentes otra vez."
          : "Si ya pagaste y no ves tu número de pedido, llámanos y te ayudamos."}</p>
        <div class="pd-acciones">
          <a class="btn-cta" href="bicicletas.html">Volver a la tienda</a>
          <a class="pd-btn" href="${tel}">Llamar al ${esc(NEGOCIO.telefono)}</a>
        </div>
      </div>`;
    return;
  }

  const tienda = !!datos && datos.entrega !== "domicilio";
  const entregaTxt = datos ? (tienda ? "Recoges en tienda" : "Envío a domicilio") : "";
  const invitado = datos ? datos.invitado : !user;
  const productos = (datos?.productos || []).map(p => `
    <li><b>${esc(p.title)}</b><span>${p.qty > 1 ? `${p.qty} piezas · ` : ""}${p.talla ? `Talla ${esc(p.talla)}` : ""}</span></li>`).join("");
  const filas = (datos?.productos || []).map(p => `
    <div class="pd-mini__fila">
      ${p.img ? `<img class="pd-mini__foto" src="${esc(p.img)}" alt="" loading="lazy">` : `<span class="pd-mini__foto pd-mini__foto--vacia">🚲</span>`}
      <span><b>${p.qty > 1 ? p.qty + "x " : ""}${esc(p.title)}</b>${p.talla ? `<small>Talla ${esc(p.talla)}</small>` : ""}</span>
    </div>`).join("");

  if (aprobado && (datos || confirmado)) cont.innerHTML = `
    <div class="pd-caja pd-caja--ok">
      <h1 class="pd-ok"><span class="pd-ok__i">✓</span>Compra completada</h1>
      <div class="pd-info">
        <div class="pd-info__folio">
          <span><span class="pd-info__k">Número de pedido</span><b class="pd-info__ref">${esc(ref)}</b></span>
          <button class="pd-folio__cp" id="pdCopiar" type="button">Copiar</button>
        </div>
        ${filas}
        ${entregaTxt || !invitado ? `<div class="pd-info__entrega">
          <span>${entregaTxt}</span>
          ${invitado ? "" : `<a class="pd-info__seguir" href="cuenta.html#pedidos">Seguir mi pedido →</a>`}
        </div>` : ""}
      </div>
      <p class="pd-final" style="margin:0 0 18px">${tienda ? "Te esperamos en la tienda. Si tienes dudas, llámanos y dinos tu número de pedido." : "Ya estamos preparando tu envío. Si tienes dudas, llámanos y dinos tu número de pedido."}</p>
      <div class="pd-acciones">
        ${tienda ? `<a class="btn-cta" href="${NEGOCIO.mapa}" target="_blank" rel="noopener">📍 Cómo llegar a la tienda</a>` : ""}
        <a class="pd-btn" href="bicicletas.html">Seguir viendo</a>
      </div>
      ${invitado ? `<p class="pd-final">Guarda tu número de pedido <b>${esc(ref)}</b>: como compraste sin cuenta, solo lo vas a tener aquí.</p>` : ""}
    </div>`;
  else cont.innerHTML = `
    <div class="pd-caja">
      <div class="pd-icono ${enRevision ? "pd-icono--espera" : ""}">${enRevision ? "⏳" : "✓"}</div>
      <h1 class="pd-titulo">${enRevision ? (aprobado ? "Tu pago está en revisión" : "Tu pago está pendiente") : "¡Listo, recibimos tu pago!"}</h1>
      <p class="pd-sub">${enRevision
        ? (aprobado ? "Estamos confirmando tu pago con Mercado Pago. Si ya pagaste, en unos minutos aparece en tu cuenta." : "En cuanto Mercado Pago confirme tu pago, tu pedido queda listo.")
        : tienda ? "Tu pedido ya está apartado. Te esperamos en la tienda." : "Ya estamos preparando tu envío."}</p>
      <div class="pd-folio">
        <span class="pd-folio__k">Tu número de pedido</span>
        <b class="pd-folio__v">${esc(ref)}</b>
        <button class="pd-folio__cp" id="pdCopiar" type="button">Copiar</button>
      </div>
      ${invitado
        ? `<p class="pd-aviso"><b>Guarda este número.</b> Cópialo o tómale captura: como compraste sin cuenta, no lo vas a poder ver después en la página. Si tienes dudas, llámanos y dinos tu número de pedido.</p>`
        : `<p class="pd-nota">Puedes seguir tu pedido paso a paso en tu cuenta.</p>`}
      ${productos ? `<ul class="pd-lista">${productos}</ul>` : ""}
      ${entregaTxt ? `<div class="pd-entrega"><span class="pd-entrega__k">${entregaTxt}</span><span class="pd-entrega__v">${tienda ? `Tel. ${esc(NEGOCIO.telefono)}` : "Te avisamos cuando salga."}</span></div>` : ""}
      <div class="pd-acciones">
        ${tienda ? `<a class="btn-cta" href="${NEGOCIO.mapa}" target="_blank" rel="noopener">📍 Cómo llegar a la tienda</a>` : ""}
        ${invitado ? "" : `<a class="pd-btn" href="cuenta.html#pedidos">Ver mis pedidos</a>`}
        <a class="pd-btn" href="bicicletas.html">Seguir viendo</a>
      </div>
    </div>`;

  $("#pdCopiar").onclick = async () => {
    try {
      await navigator.clipboard.writeText(ref);
      $("#pdCopiar").textContent = "¡Copiado!";
      setTimeout(() => { const b = $("#pdCopiar"); if (b) b.textContent = "Copiar"; }, 1600);
    } catch { }
  };
}

pintar(null);
dbListo.then(db => {
  pintar(db.usuarioAhora?.() || null);
  db.onAuth(user => { confirmado = false; pintar(user); confirmar(db, user); });
}).catch(() => {});
