import { AVISO_WEBHOOK, CANCELAR_WEBHOOK, COBRO_WEBHOOK, PEDIDO_WEBHOOK, ENVIO_DOMICILIO, WHATSAPP_NUMERO, NEGOCIO, PAGO_TARJETA } from "./config.js?v=42";
import { campoTelefono, conectarTelefono, leerTelefono } from "./telefono.js?v=42";
import { escH } from "./catalogo.js?v=42";
import { track } from "./track.js?v=42";

const dbListo = import("./db.js?v=42").then(m => m.db);
const abrirLogin = (...a) => import("./auth.js?v=42").then(m => m.abrirLogin(...a));
let db = null;

const money = n => "$" + Number(n).toLocaleString("es-MX");
const LIMA = "#c6f032";

const CLABE_TRANSFERENCIA = "646180157099887766";
const BANCO_TRANSFERENCIA = "STP";
const BENEFICIARIO_TRANSFERENCIA = "Casa Norco (Cueva Bicycles)";

function nuevoFolio() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const r = crypto.getRandomValues(new Uint8Array(6));
  return "CN-" + Array.from(r, x => abc[x % abc.length]).join("");
}

let user = null, perfil = null;
dbListo.then(d => {
  db = d;
  d.onAuth(async u => {
    user = u;
    perfil = u ? await d.getPerfil(u.uid).catch(() => null) : null;
  });
}).catch(() => {});

export function iniciarPago({ productos, entrega, onError }) {
  pedirDatos(entrega, datos => enviarPago({ productos, entrega, ...datos }, onError), onError);
}

function enviarPago(payload, onError) {
  const ref = nuevoFolio();
  const { invitado, ...cuerpo } = payload;
  guardarUltimo(ref, payload);
  track("pago_mercadopago", { entrega: payload.entrega, items: (payload.productos || []).length, ref, cliente: payload.cliente || "" });
  const av = aviso("Te llevamos a Mercado Pago…");
  dbListo.then(d => d.token()).catch(() => null).then(idToken => fetch(COBRO_WEBHOOK, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      productos: (cuerpo.productos || []).map(p => ({ id: p.id, qty: p.qty, talla: p.talla || "", title: p.title || "" })),
      entrega: cuerpo.entrega, cliente: cuerpo.cliente || "", telefono: cuerpo.telefono || "", direccion: cuerpo.direccion || "",
      idToken: idToken || "", folio: ref, regreso: new URL("pedido.html", location.href).href
    })
  })).then(r => r.json()).then(d => {
    if (d.link) { track("sale_a_pagar", { proveedor: "Mercado Pago", ref, cliente: cuerpo.cliente || "" }); setTimeout(() => { window.location.href = d.link; }, 200); return; }
    throw new Error("sin link");
  }).catch(() => { av.remove(); if (onError) onError(); });
}

export function iniciarTransferencia(args) {
  const { productos, entrega, total, onError } = args;
  const ahora = db?.usuarioAhora?.();
  if (!user && ahora?.uid) user = ahora;
  if (!user) {
    abrirLogin("login", () => {
      const u = db?.usuarioAhora?.();
      if (u?.uid) { user = u; perfil = null; iniciarTransferencia(args); }
    }, "Para pagar por transferencia entra o crea tu cuenta: así apartamos tu pedido a tu nombre y lo sigues paso a paso.");
    return;
  }
  pedirDatos(entrega, datos => mostrarClabe({ productos, entrega, total, ...datos }), onError);
}

async function registrarPedido({ productos, entrega, cliente, telefono, direccion, ref }) {
  const idToken = await dbListo.then(d => d.token()).catch(() => null);
  if (!idToken) return { skip: "sin sesion" };
  return fetch(PEDIDO_WEBHOOK, {
    method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
    body: JSON.stringify({
      metodo: "transferencia", idToken, ref,
      productos: (productos || []).map(p => ({ id: p.id, qty: p.qty, talla: p.talla || "" })),
      metadata: { entrega, cliente: cliente || "", telefono: telefono || "", direccion: direccion || "" }
    })
  }).then(r => r.ok ? r.json() : { skip: "servidor" }).catch(() => ({ skip: "red" }));
}

async function mostrarClabe({ productos, entrega, total, cliente, telefono, direccion }) {
  if (document.getElementById("trOverlay") || mostrarClabe.enCurso) return;
  mostrarClabe.enCurso = true;
  const av = aviso("Apartando tu pedido…");
  const intento = nuevoFolio();
  const r = await registrarPedido({ productos, entrega, cliente, telefono, direccion, ref: intento });
  av.remove();
  mostrarClabe.enCurso = false;
  if (!r || r.venta !== true) {
    const MOTIVOS = {
      "red": "No nos pudimos conectar. Revisa tu internet y vuelve a intentarlo. No se apartó nada.",
      "sin sesion": "Tu sesión se cerró. Vuelve a entrar a tu cuenta e inténtalo otra vez. No se apartó nada.",
      "sin existencias": "Ya no hay existencias de algo que pediste. No se apartó nada.",
      "demasiados pedidos sin pagar": "Ya tienes 3 pedidos por transferencia sin pagar. Paga o espera a que venzan para hacer otro.",
      "sin productos": "Tu carrito está vacío.",
      "demasiadas piezas": `Por transferencia puedes apartar hasta 5 piezas por pedido. Quita algunas${PAGO_TARJETA ? " o paga con tarjeta" : " o haz otro pedido"}. No se apartó nada.`,
      "correo sin verificar": "Para apartar necesitas confirmar tu correo. Te mandamos un enlace (revisa también spam): ábrelo y vuelve a intentarlo. No se apartó nada.",
      "telefono con pedidos": "Ese WhatsApp ya tiene 3 pedidos por transferencia sin pagar. Paga o espera a que venzan para hacer otro.",
      "datos": "Revisa tu nombre y tu WhatsApp e inténtalo otra vez. No se apartó nada."
    };
    if (r && r.skip === "correo sin verificar") dbListo.then(d => d.mandarVerificacion?.()).catch(() => { });
    const err = aviso(MOTIVOS[(r && r.skip) || ""] || `No pudimos registrar tu pedido. No se apartó nada. Escríbenos por WhatsApp al ${NEGOCIO.telefono} y te ayudamos.`);
    err.style.cursor = "pointer";
    err.onclick = () => err.remove();
    setTimeout(() => err.remove(), r && r.skip === "correo sin verificar" ? 12000 : 6000);
    return;
  }
  const ref = String(r.folio || r.id || intento).replace(/^TR-/, "");
  const totalFinal = Number(r.total) > 0 ? Number(r.total) : total;
  track("transferencia", { ref, total: totalFinal, cliente: cliente || "" });
  const apartados = Array.isArray(r.lineas) && r.lineas.length
    ? r.lineas.map(l => ({ qty: l.qty, title: l.nombre, talla: l.talla }))
    : (productos || []);
  const resumen = apartados.map(p => `${p.qty}x ${p.title}${p.talla ? " (talla " + p.talla + ")" : ""}`).join(", ");
  const entregaTxt = entrega === "domicilio" ? `Entrega a domicilio: ${direccion || ""}` : "Recoge en tienda";
  const waMsg = encodeURIComponent(`Hola, hice mi pedido en la web (pedido ${ref}).\nProductos: ${resumen}\nTotal: ${money(totalFinal)}${r.mayorista ? " (precio mayorista)" : ""}\n${entregaTxt}\nAquí está mi comprobante de la transferencia.`);
  const waLink = `https://wa.me/${WHATSAPP_NUMERO}?text=${waMsg}`;
  const ov = document.createElement("div");
  ov.id = "trOverlay";
  ov.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.74);backdrop-filter:blur(3px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px";
  const caja = "background:#141416;border:1px solid #26262c;border-radius:18px;max-width:440px;width:100%;padding:24px;font-family:inherit;color:#f4f4f5;max-height:92vh;overflow:auto";
  const lima = `display:flex;align-items:center;justify-content:center;width:100%;text-align:center;background:${LIMA};color:#0a0a0a;border:none;border-radius:12px;padding:15px;font-weight:800;font-size:17px;text-decoration:none;cursor:pointer;font-family:inherit;box-sizing:border-box`;
  const fila = (k, v) => `<div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:9px"><span style="color:#9a9aa2;font-size:15px">${k}</span>${v}</div>`;
  const cab = t => `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><h3 style="margin:0;font-size:22px;font-weight:800">${t}</h3><button id="trClose" aria-label="Cerrar" style="background:none;border:none;color:#9a9aa2;font-size:24px;cursor:pointer;line-height:1">✕</button></div>`;
  const pedidoNum = `<div style="display:flex;justify-content:space-between;align-items:baseline"><span style="color:#9a9aa2;font-size:15px">Número de pedido</span><b style="font-size:20px;letter-spacing:.06em;white-space:nowrap">${escH(ref)}</b></div>`;
  const datosBanco = `
      <div style="background:#0e0e11;border:1px solid #2a2a30;border-radius:12px;padding:14px 14px 6px;margin-bottom:16px">
        ${fila("Banco", `<b>${BANCO_TRANSFERENCIA}</b>`)}
        ${fila("Beneficiario", `<b style="text-align:right">${BENEFICIARIO_TRANSFERENCIA}</b>`)}
        <div style="margin-bottom:10px"><div style="display:flex;justify-content:space-between;align-items:center"><span style="color:#9a9aa2;font-size:15px">CLABE</span><button id="trCopy" style="background:#26262c;border:none;color:${LIMA};border-radius:8px;padding:5px 11px;font-size:14px;cursor:pointer">Copiar</button></div><b style="display:block;margin-top:6px;font-size:clamp(17px,5.2vw,21px);letter-spacing:.5px;white-space:nowrap">${CLABE_TRANSFERENCIA}</b></div>
        ${fila("Monto", `<b style="color:${LIMA};font-size:21px">${money(totalFinal)}</b>`)}
        ${r.mayorista ? `<p style="margin:-4px 0 10px;font-size:13px;color:${LIMA}">Con tu precio mayorista (−10%).</p>` : ""}
      </div>`;
  const paso1 = `
    <div style="${caja}">
      ${cab("Paga por transferencia")}
      <p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#9a9aa2">Transfiere el monto a esta cuenta. Te apartamos tu pedido 2 horas para que transfieras; al dar «Ya transferí» te lo guardamos 48 horas. Si te equivocaste, cierra con la ✕ y se cancela.</p>
      ${datosBanco}
      <p style="margin:0 0 10px;font-size:16.5px;line-height:1.45;color:#f4f4f5;font-weight:700">Cuando termines la transferencia, da clic aquí:</p>
      <button type="button" id="trYa" style="${lima}">Ya transferí</button>
    </div>`;
  const paso2 = `
    <div style="${caja}">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px"><h3 style="margin:0;display:flex;align-items:center;gap:12px;font-size:24px;font-weight:800;color:${LIMA}"><span style="width:40px;height:40px;flex:none;border-radius:50%;display:grid;place-items:center;font-size:20px;background:#1f2a0b;color:${LIMA};border:1px solid #3d4f17">✓</span>¡Gracias por tu compra!</h3><button id="trClose" aria-label="Cerrar" style="background:none;border:none;color:#9a9aa2;font-size:24px;cursor:pointer;line-height:1">✕</button></div>
      <p style="margin:0 0 12px;font-size:17px;line-height:1.45;color:#f4f4f5;font-weight:700">Mándanos tu comprobante al <span style="color:${LIMA};white-space:nowrap">${NEGOCIO.telefono}</span> o da clic aquí:</p>
      <a href="${waLink}" target="_blank" rel="noopener" style="${lima};margin-bottom:14px">Enviar comprobante por WhatsApp</a>
      <div style="background:#0e0e11;border:1px solid #2a2a30;border-radius:12px;padding:14px;margin-bottom:12px">
        ${fila("Tu pedido", `<b style="text-align:right;max-width:60%">${escH(resumen)}</b>`)}
        ${fila("Monto", `<b style="color:${LIMA};font-size:21px">${money(totalFinal)}</b>`)}
        ${pedidoNum}
      </div>
      <p style="margin:0 0 4px;font-size:14.5px;line-height:1.5;color:#9a9aa2">En cuanto confirmemos tu pago te avisamos. Si en 48 horas no recibimos el comprobante, el pedido se cancela solo.</p>
      ${entrega === "domicilio" ? "" : `<a href="${NEGOCIO.mapa}" target="_blank" rel="noopener" style="display:block;text-align:center;margin-top:10px;border:1px solid #2e2e36;color:#f4f4f5;border-radius:12px;padding:13px;font-weight:700;font-size:16px;text-decoration:none">📍 Cómo llegar a la tienda</a>`}
      <p style="margin:14px 0 0;font-size:15px;line-height:1.55;color:#9a9aa2">Puedes seguir tu pedido paso a paso en <a href="cuenta.html#pedidos" style="color:${LIMA}">Mi cuenta</a>.</p>
    </div>`;
  let paso = 1;
  const q = s => ov.querySelector(s);
  const cerrar = () => ov.remove();
  const cancelar = async () => {
    if (!confirm(`¿Cancelar el pedido ${ref}? Lo apartado vuelve a la tienda y puedes hacerlo otra vez.\n\nSi ya transferiste, mejor da clic en «Ya transferí».`)) return;
    const x = q("#trClose");
    x.disabled = true;
    const idToken = await dbListo.then(d => d.token()).catch(() => null);
    const res = await fetch(CANCELAR_WEBHOOK, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: r.id, idToken })
    }).then(x => x.json()).catch(() => ({ ok: false, motivo: "red" }));
    if (res.ok) {
      track("transferencia_cancelada_cliente", { ref });
      ov.remove();
      const a = aviso(`Listo, cancelamos el pedido ${ref}. Ya puedes hacerlo otra vez.`);
      a.style.cursor = "pointer"; a.onclick = () => a.remove(); setTimeout(() => a.remove(), 5000);
      return;
    }
    x.disabled = false;
    alert(res.motivo === "ya no se puede" ? "Este pedido ya no se puede cancelar desde aquí. Escríbenos por WhatsApp." : "No se pudo cancelar. Revisa tu internet e inténtalo otra vez.");
  };
  const pintar = () => {
    ov.innerHTML = paso === 1 ? paso1 : paso2;
    q("#trClose").onclick = paso === 1 ? cancelar : cerrar;
    const btnCopy = q("#trCopy");
    if (btnCopy) btnCopy.onclick = () => {
      navigator.clipboard?.writeText(CLABE_TRANSFERENCIA.replace(/\s/g, ""));
      btnCopy.textContent = "Copiado ✓";
    };
    if (paso === 2) return;
    q("#trYa").onclick = async () => {
      if (!confirm("¿Ya hiciste la transferencia? Después de esto ya no se puede cancelar el pedido desde la página.")) return;
      const btn = q("#trYa");
      btn.disabled = true; btn.textContent = "Avisando…";
      const idToken = await dbListo.then(d => d.token()).catch(() => null);
      const listo = await fetch(AVISO_WEBHOOK, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo: "transferi", id: r.id, idToken }) })
        .then(x => x.ok ? x.json() : null).then(x => !!(x && x.ok)).catch(() => false);
      if (!listo) {
        btn.disabled = false; btn.textContent = "Ya transferí";
        alert("No pudimos avisar a la tienda. Revisa tu internet y vuelve a dar clic en «Ya transferí». Tu pedido sigue apartado.");
        return;
      }
      track("ya_transferi", { ref, total: totalFinal });
      track("compra", { via: "transferencia", porConfirmar: true, ref, total: totalFinal });
      paso = 2;
      pintar();
    };
  };
  ov.addEventListener("click", e => { if (e.target === ov && paso === 2) cerrar(); });
  document.body.appendChild(ov);
  pintar();
}

function aviso(txt) {
  const d = document.createElement("div");
  d.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.74);backdrop-filter:blur(3px);z-index:9999;display:flex;align-items:center;justify-content:center;color:#f4f4f5;font-weight:800;font-size:16px;padding:20px;text-align:center;line-height:1.5";
  d.textContent = txt;
  document.body.appendChild(d);
  return d;
}

function guardarUltimo(ref, payload) {
  let cat = [];
  try { cat = JSON.parse(localStorage.getItem("cn_catalogo_v1") || "[]"); } catch { }
  const fotoDe = id => {
    const im = (Array.isArray(cat) ? cat.find(x => x.id === id) : null)?.imagen || "";
    return /^data:/.test(im) ? "" : im;
  };
  try {
    localStorage.setItem("cn_ultimo_pedido", JSON.stringify({
      ref, entrega: payload.entrega, invitado: !!payload.invitado,
      productos: (payload.productos || []).map(p => ({ id: p.id, title: p.title, talla: p.talla || "", qty: p.qty, img: fotoDe(p.id) })),
      fecha: new Date().toISOString()
    }));
  } catch { }
}

function telValido(raw) {
  const s = String(raw || "").trim();
  let d = s.replace(/\D/g, "");
  if (s.startsWith("+") || s.startsWith("00")) {
    if (s.startsWith("00")) d = d.slice(2);
    if (!d.startsWith("52")) return d.length >= 8 && d.length <= 15;
    d = d.slice(2);
    if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
    return d.length === 10;
  }
  return d.length === 10 || (d.length === 12 && d.startsWith("52")) || (d.length === 13 && d.startsWith("521"));
}

function datosCompletos(p, entrega) {
  if (!p || !p.nombre || !telValido(p.telefono)) return false;
  if (entrega === "domicilio" && !(p.calle && p.colonia && p.cp && p.ciudad && p.estado)) return false;
  return true;
}

const direccionDe = p => `${p.calle}, Col. ${p.colonia}, ${p.ciudad}, ${p.estado}, C.P. ${p.cp}${p.referencias ? " (" + p.referencias + ")" : ""}`;

async function pedirDatos(entrega, onConfirm, onCancel) {
  const u = user || db?.usuarioAhora?.();
  if (u && u.uid) {
    user = u;
    if (!perfil && db) perfil = await db.getPerfil(u.uid).catch(() => null);
    if (datosCompletos(perfil, entrega)) {
      confirmarDatos(entrega, perfil, onConfirm, onCancel);
      return;
    }
    abrirModal(entrega, d => onConfirm({ ...d, invitado: false }), onCancel);
    return;
  }
  elegirModo(modo => {
    if (modo === "invitado") {
      abrirModal(entrega, d => onConfirm({ ...d, invitado: true }), onCancel);
      return;
    }
    abrirLogin("login", () => {
      const ahora = db?.usuarioAhora?.();
      if (!ahora?.uid) return;
      user = ahora;
      perfil = null;
      pedirDatos(entrega, onConfirm, onCancel);
    });
  });
}

const fondo = "position:fixed;inset:0;background:rgba(0,0,0,.74);backdrop-filter:blur(3px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px";
const tarjeta = "background:#141416;border:1px solid #26262c;border-radius:18px;max-width:440px;width:100%;padding:24px;font-family:inherit;color:#f4f4f5;max-height:92vh;overflow:auto";
const botonLima = `background:${LIMA};color:#0a0a0a;border:none;border-radius:12px;padding:14px;font-weight:800;font-size:16.5px;cursor:pointer;font-family:inherit;width:100%`;

function confirmarDatos(entrega, p, onConfirm, onCancel) {
  if (document.getElementById("dirOverlay")) return;
  const ov = document.createElement("div");
  ov.id = "dirOverlay";
  ov.style.cssText = fondo;
  const casa = entrega === "domicilio";
  ov.innerHTML = `
    <div style="${tarjeta}">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <h3 style="margin:0;font-size:22px;font-weight:800">${casa ? "¿Lo enviamos aquí?" : "¿Todo bien con tus datos?"}</h3>
        <button id="cdClose" aria-label="Cerrar" style="background:none;border:none;color:#9a9aa2;font-size:24px;cursor:pointer;line-height:1">✕</button>
      </div>
      <div style="background:#0e0e11;border:1px solid #2a2a30;border-radius:12px;padding:14px;margin:12px 0 16px;font-size:15px;line-height:1.6">
        <b>${escH(p.nombre)}</b><br><span style="color:#b8b8c0">${escH(p.telefono)}</span>
        ${casa ? `<br><span style="color:#b8b8c0">${escH(direccionDe(p))}</span><br><span style="color:#9a9aa2;font-size:13.5px">Envío a domicilio +${money(ENVIO_DOMICILIO)}</span>` : `<br><span style="color:#9a9aa2;font-size:13.5px">Recoges en la tienda</span>`}
      </div>
      <button id="cdSi" style="${botonLima}">Sí, continuar</button>
      <button id="cdCambiar" style="width:100%;margin-top:10px;background:none;border:1px solid #2e2e36;color:#f4f4f5;border-radius:12px;padding:12px;font-size:15px;cursor:pointer;font-family:inherit">Cambiar datos</button>
    </div>`;
  document.body.appendChild(ov);
  const q = s => ov.querySelector(s);
  q("#cdClose").onclick = () => { ov.remove(); onCancel?.(); };
  q("#cdSi").onclick = () => { ov.remove(); onConfirm({ cliente: p.nombre, telefono: p.telefono, direccion: casa ? direccionDe(p) : "", invitado: false }); };
  q("#cdCambiar").onclick = () => { ov.remove(); abrirModal(entrega, d => onConfirm({ ...d, invitado: false }), onCancel); };
}

function elegirModo(onElegir) {
  if (document.getElementById("modoOverlay")) return;
  const ov = document.createElement("div");
  ov.id = "modoOverlay";
  ov.style.cssText = fondo;
  const opcion = "display:block;width:100%;text-align:left;background:#1a1a1e;border:1px solid #2a2a30;border-radius:14px;padding:15px 16px;margin-top:10px;color:#f4f4f5;cursor:pointer;font-family:inherit";
  ov.innerHTML = `
    <div style="${tarjeta}">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
        <h3 style="margin:0;font-size:22px;font-weight:800">¿Cómo quieres comprar?</h3>
        <button id="modoClose" aria-label="Cerrar" style="background:none;border:none;color:#9a9aa2;font-size:24px;cursor:pointer;line-height:1">✕</button>
      </div>
      <p style="margin:0 0 6px;font-size:15px;color:#9a9aa2">Elige una opción para seguir con tu pedido.</p>
      <button type="button" data-modo="cuenta" style="${opcion}">
        <b style="display:block;font-size:16.5px;margin-bottom:4px;color:${LIMA}">Con mi cuenta</b>
        <span style="font-size:15px;color:#b8b8c0;line-height:1.5">Entra con Google o con tu correo. Tus datos se guardan y sigues tu pedido paso a paso.</span>
      </button>
      <button type="button" data-modo="invitado" style="${opcion}">
        <b style="display:block;font-size:16.5px;margin-bottom:4px">Sin cuenta</b>
        <span style="font-size:15px;color:#b8b8c0;line-height:1.5">Solo tu nombre y WhatsApp. Al final te damos tu número de pedido; guárdalo, porque sin cuenta no lo vas a poder ver después.</span>
      </button>
    </div>`;
  document.body.appendChild(ov);
  const cerrar = () => ov.remove();
  ov.querySelector("#modoClose").onclick = cerrar;
  ov.addEventListener("click", e => {
    if (e.target === ov) { cerrar(); return; }
    const b = e.target.closest("[data-modo]");
    if (!b) return;
    cerrar();
    onElegir(b.dataset.modo);
  });
}

function abrirModal(entrega, onConfirm, onCancel) {
  const aDomicilio = entrega === "domicilio";
  if (document.getElementById("dirOverlay")) return;
  const ov = document.createElement("div");
  ov.id = "dirOverlay";
  ov.style.cssText = fondo;
  ov.innerHTML = `
    <div style="${tarjeta}">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
        <h3 style="margin:0;font-size:22px;font-weight:800">${aDomicilio ? "¿A dónde te lo enviamos?" : "¿Quién recoge el pedido?"}</h3>
        <button id="dirClose" aria-label="Cerrar" style="background:none;border:none;color:#9a9aa2;font-size:24px;cursor:pointer;line-height:1">✕</button>
      </div>
      <p style="margin:0 0 16px;font-size:15px;color:#9a9aa2">${aDomicilio
        ? "Envío a domicilio (+" + money(ENVIO_DOMICILIO) + "). Llena tus datos para la entrega."
        : "Recoges en la tienda. Necesitamos tu nombre y WhatsApp para tu pedido."}</p>
      <div style="display:flex;flex-direction:column;gap:10px">
        <input id="dNombre" placeholder="Nombre completo" autocomplete="name" maxlength="80" style="${inpBase()}">
        ${campoTelefono("dTel", inpBase())}
        ${aDomicilio ? `
        <input id="dCalle" placeholder="Calle y número" autocomplete="address-line1" maxlength="120" style="${inpBase()}">
        <div style="display:flex;gap:10px">
          <input id="dCol" placeholder="Colonia" maxlength="80" style="${inpBase()};flex:2">
          <input id="dCP" placeholder="C.P." inputmode="numeric" autocomplete="postal-code" maxlength="5" style="${inpBase()};flex:1">
        </div>
        <div style="display:flex;gap:10px">
          <input id="dCiudad" placeholder="Ciudad" maxlength="80" style="${inpBase()};flex:1">
          <input id="dEstado" placeholder="Estado" maxlength="60" style="${inpBase()};flex:1">
        </div>
        <input id="dRef" placeholder="Referencias (opcional)" maxlength="200" style="${inpBase()}">` : ""}
        ${user ? `<label style="display:flex;align-items:center;gap:10px;font-size:15px;color:#d8d8de;cursor:pointer;margin-top:2px;line-height:1.4"><input type="checkbox" id="dGuardar" checked style="width:20px;height:20px;flex:0 0 auto;accent-color:${LIMA}"> Guardar mis datos para la próxima compra</label>` : ""}
        <div id="dErr" role="alert" style="color:#ff6b6b;font-size:14.5px;min-height:16px"></div>
        <button id="dGo" style="${botonLima}">Continuar al pago</button>
        <p style="margin:8px 0 0;font-size:12.5px;color:#8a8a92;line-height:1.5">Usamos tus datos solo para registrar, cobrar y entregar tu pedido. <a href="legales.html#privacidad" target="_blank" rel="noopener" style="color:${LIMA}">Aviso de privacidad</a></p>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const $ = s => ov.querySelector(s);
  if (perfil) {
    const pre = { dNombre: perfil.nombre, dCalle: perfil.calle, dCol: perfil.colonia, dCP: perfil.cp, dCiudad: perfil.ciudad, dEstado: perfil.estado, dRef: perfil.referencias };
    for (const [id, v] of Object.entries(pre)) { const el = $("#" + id); if (v && el) el.value = v; }
  }
  conectarTelefono(ov, "dTel", perfil?.telefono || "");
  const cerrar = () => { ov.remove(); if (onCancel) onCancel(); };
  $("#dirClose").onclick = cerrar;
  $("#dGo").onclick = () => {
    const v = id => { const el = $("#" + id); return el ? el.value.trim() : ""; };
    const nombre = v("dNombre"), lt = leerTelefono(ov, "dTel"), tel = lt.valor;
    if (nombre.length < 2) { $("#dErr").textContent = "Pon tu nombre."; return; }
    if (!lt.ok) { $("#dErr").textContent = lt.error; return; }
    const calle = v("dCalle"), col = v("dCol"), cp = v("dCP"), ciudad = v("dCiudad"), estado = v("dEstado"), ref = v("dRef");
    if (aDomicilio && (!calle || !col || !cp || !ciudad || !estado)) { $("#dErr").textContent = "Completa calle, colonia, C.P., ciudad y estado."; return; }
    if (aDomicilio && !/^\d{5}$/.test(cp)) { $("#dErr").textContent = "El C.P. son 5 números."; return; }
    const direccion = aDomicilio ? direccionDe({ calle, colonia: col, cp, ciudad, estado, referencias: ref }) : "";
    if (user && db && $("#dGuardar")?.checked) {
      const guardar = { nombre, telefono: tel, email: user.email, actualizado: new Date().toISOString() };
      if (aDomicilio) Object.assign(guardar, { calle, colonia: col, cp, ciudad, estado, referencias: ref });
      db.guardarPerfil(user.uid, guardar).catch(() => {});
      perfil = { ...(perfil || {}), ...guardar };
    }
    $("#dGo").disabled = true; $("#dGo").textContent = "Un momento…";
    ov.remove();
    onConfirm({ cliente: nombre, telefono: tel, direccion });
  };
}

function inpBase() { return "width:100%;padding:12px 14px;border-radius:11px;border:1px solid #2a2a30;background:#0e0e11;color:#f4f4f5;font-size:16px;outline:none;box-sizing:border-box;font-family:inherit"; }
