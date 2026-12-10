import { db } from "./db.js?v=42";
import { DUENOS, EDAD_MINIMA, BORRAR_CUENTA_WEBHOOK, WHATSAPP_NUMERO } from "./config.js?v=42";
import { catalogoRapido, escH } from "./catalogo.js?v=42";
import { vieneDeGoogle, leerRegreso, volverSeguro } from "./google.js?v=42";
import { campoTelefono, conectarTelefono, leerTelefono, ponerTelefono } from "./telefono.js?v=42";
import { edadDe } from "./auth.js?v=42";

const OWNER_EMAILS = DUENOS;
const esDueno = u => !!u && OWNER_EMAILS.includes((u.email || "").toLowerCase());

const $ = s => document.querySelector(s);
let user = null;

function set(id, v) { const e = $("#" + id); if (e && v != null) e.value = v; }
const telCaja = $("#fTelCaja");
if (telCaja) { telCaja.innerHTML = campoTelefono("fTel", "width:100%;padding:14px 15px;border-radius:4px;border:1px solid #262626;background:#0a0a0a;color:#f4f4f5;font-size:15px;outline:none;box-sizing:border-box;font-family:inherit"); conectarTelefono(document, "fTel", ""); }
function val(id) { return ($("#" + id).value || "").trim(); }

function render() {
  $("#cuentaOut").style.display = user ? "none" : "";
  $("#cuentaIn").style.display = user ? "" : "none";
  if (user) { $("#cuentaEmail").textContent = user.email; const av = $("#cuentaAvatar"); if (av) av.textContent = (user.email || "?").charAt(0).toUpperCase(); }
  const panelBtn = $("#cuentaPanel");
  if (panelBtn) panelBtn.style.display = esDueno(user) ? "" : "none";
}

async function loadPerfil(uid) {
  try {
    const p = await db.getPerfil(uid);
    if (!p) return;
    set("fNombre", p.nombre); ponerTelefono(document, "fTel", p.telefono || ""); set("fCalle", p.calle);
    set("fCol", p.colonia); set("fCP", p.cp); set("fCiudad", p.ciudad);
    set("fEstado", p.estado); set("fRef", p.referencias);
  } catch (_) {}
}

db.onAuth(u => {
  user = u;
  render();
  if (u) { loadPerfil(u.uid); loadMayoreo(u.uid); pintarCompras(u.uid); }
});

async function loadMayoreo(uid) {
  const txt = $("#mayoreoTxt"), btn = $("#mayoreoBtn");
  if (!txt || !btn) return;
  let m = null;
  try { m = await db.getMiMayoreo(uid); } catch (_) {}
  const estado = m?.estado;
  if (estado === "aprobado") {
    txt.innerHTML = "<b style='color:#c6f032'>✓ Eres mayorista.</b> Tienes <b>−10%</b> en todas tus compras.";
    btn.style.display = "none";
  } else if (estado === "pendiente") {
    txt.textContent = "Tu solicitud está en revisión. Te avisamos pronto.";
    btn.style.display = "none";
  } else if (estado === "rechazado") {
    txt.textContent = "Tu solicitud no fue aprobada. Si crees que es un error, escríbenos.";
    btn.style.display = "none";
  } else {
    txt.textContent = "¿Compras al por mayor? Pide tu cuenta de mayorista y obtén −10% en todo.";
    btn.style.display = "";
    btn.disabled = false; btn.textContent = "Solicitar ser mayorista";
  }
}

$("#mayoreoBtn")?.addEventListener("click", async () => {
  if (!user) return;
  const btn = $("#mayoreoBtn"); btn.disabled = true; btn.textContent = "Enviando…";
  try {
    const p = await db.getPerfil(user.uid).catch(() => null);
    await db.solicitarMayoreo(user.uid, { email: user.email, nombre: p?.nombre || "" });
    await loadMayoreo(user.uid);
  } catch (err) {
    btn.disabled = false; btn.textContent = "Solicitar ser mayorista";
    $("#mayoreoTxt").textContent = "No se pudo enviar la solicitud. Intenta más tarde.";
  }
});

$("#cuentaEntrar")?.addEventListener("click", () => document.getElementById("authBtn")?.click());

$("#cuentaGuardar")?.addEventListener("click", async () => {
  if (!user) return;
  const lt = leerTelefono(document, "fTel");
  if (!lt.ok && !lt.vacio) { const m = $("#cuentaMsg"); m.style.color = "#ff6b6b"; m.textContent = lt.error; return; }
  const data = {
    nombre: val("fNombre"), telefono: lt.valor, calle: val("fCalle"),
    colonia: val("fCol"), cp: val("fCP"), ciudad: val("fCiudad"), estado: val("fEstado"),
    referencias: val("fRef"), email: user.email, actualizado: new Date().toISOString()
  };
  const btn = $("#cuentaGuardar"); btn.disabled = true; const o = btn.textContent; btn.textContent = "Guardando…";
  const msg = $("#cuentaMsg"); msg.textContent = ""; msg.style.color = "#c6f032";
  try {
    await db.guardarPerfil(user.uid, data);
    msg.textContent = "✓ Datos guardados.";
  } catch (err) {
    msg.style.color = "#ff6b6b";
    msg.textContent = (err?.code || "").includes("permission")
      ? "No se pudo guardar (permisos de Firestore). Avísale a soporte."
      : "No se pudo guardar. Intenta de nuevo.";
  }
  btn.disabled = false; btn.textContent = o;
});

$("#cuentaSalir")?.addEventListener("click", async () => { await db.logout(); });

const LIMA = "#c6f032";
const PASOS = {
  por_cobrar: { txt: "Falta tu pago", color: "#f7d154", nota: "Ya te apartamos tu pedido. Transfiere y mándanos tu comprobante; en cuanto lo confirmemos se actualiza aquí." },
  pagada: { txt: "Pagado", color: "#6fa8ff", nota: "" },
  entregada: { txt: "Entregado", color: LIMA, nota: "" },
  cancelada: { txt: "Cancelado", color: "#ff9b9b", nota: `Este pedido se canceló. Si fue un error, <a href="https://wa.me/${WHATSAPP_NUMERO}" target="_blank" rel="noopener" style="color:${LIMA};font-weight:700;text-decoration:underline">escríbenos por WhatsApp</a>.` }
};

function estadoDe(v) {
  const base = PASOS[v.estado] || PASOS.pagada;
  if (v.estado === "por_cobrar" && v.avisoTransferencia) return { ...base, txt: "Validando pago", nota: "Ya te apartamos tu pedido. Estamos validando tu transferencia; en cuanto se confirme se actualiza aquí." };
  if (v.estado === "entregada" && v.entrega === "domicilio") return { ...base, txt: "Enviado" };
  return base;
}

function cuando(iso, conHora) {
  const d = new Date(iso || 0);
  if (!d.getTime()) return "";
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const fecha = `${d.getDate()} ${meses[d.getMonth()]} ${d.getFullYear()}`;
  return conHora ? `${fecha} · ${d.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" })}` : fecha;
}

const dinero = n => "$" + Number(n || 0).toLocaleString("es-MX");

function barraPasos(v) {
  if (v.estado === "cancelada") return "";
  const casa = v.entrega === "domicilio";
  const pagoOk = v.estado !== "por_cobrar";
  const fin = v.estado === "entregada";
  const fPago = pagoOk ? (v.confirmada || v.fechaISO || "") : "";
  const pasos = casa
    ? [["Pagado", fPago], ["Apartado", fPago], ["Preparando tu envío", fPago], ["Ya lo enviamos", v.entregada || ""]]
    : [["Pagado", fPago], ["Apartado", fPago], ["Listo para recoger", fPago], ["Entregado", v.entregada || ""]];
  const hechos = [pagoOk, pagoOk, pagoOk, fin];
  const ahora = hechos.indexOf(false);
  return `<ol class="mc-pasos">${pasos.map(([t, f], i) => {
    const cls = hechos[i] ? "hecho" : (i === ahora ? "ahora" : "");
    const fecha = hechos[i] ? cuando(f, true) : (i === ahora ? (i === 0 ? (v.avisoTransferencia ? "Validando pago" : "Esperando tu pago") : (casa ? "Lo estamos preparando" : "Te esperamos")) : "Pendiente");
    return `<li class="mc-paso ${cls}"><span class="mc-paso__bola">${hechos[i] ? "✓" : i + 1}</span><span class="mc-paso__txt">${t}</span><span class="mc-paso__fecha">${fecha}</span></li>`;
  }).join("")}</ol>`;
}

function notaDe(v) {
  const e = estadoDe(v);
  if (e.nota) return e.nota;
  const casa = v.entrega === "domicilio";
  if (v.estado === "pagada") return casa ? "Ya recibimos tu pago. Estamos preparando tu envío." : "Ya recibimos tu pago y tu pedido está listo. Pasa por él a la tienda cuando quieras.";
  if (v.estado === "entregada") return casa ? "Ya enviamos tu pedido. ¡Gracias por tu compra!" : "Ya lo recogiste. ¡Gracias por tu compra!";
  return "";
}

async function pintarCompras(uid) {
  const cont = document.getElementById("misCompras");
  if (!cont) return;
  try {
    const compras = (await db.misCompras(uid)).filter(v => v.estado !== "procesando");
    if (!compras.length) {
      cont.innerHTML = `<div class="mc-vacio"><b>Aún no tienes pedidos</b><p>Cuando compres algo, aquí lo sigues paso a paso.</p><a href="bicicletas.html" class="btn-cta" style="display:inline-block">Ver bicicletas</a></div>`;
      return;
    }
    const prods = await new Promise(res => { catalogoRapido(res); setTimeout(() => res([]), 4000); }).catch(() => []);
    const foto = l => {
      const p = (prods || []).find(x => x.id === l.id);
      const src = [l.imagen, p?.imagen].find(x => x && !/^data:/.test(x)) || "";
      return src ? `<img class="mc-foto" src="${escH(src)}" alt="" loading="lazy">` : `<div class="mc-foto mc-foto--vacia"></div>`;
    };
    cont.innerHTML = compras.map(v => {
      const e = estadoDe(v);
      let lineas = [];
      try { lineas = JSON.parse(v.lineas || "[]"); } catch { }
      const items = lineas.length
        ? lineas.map(l => `<div class="mc-prod">${foto(l)}<div><b>${escH(l.nombre || l.id)}</b><div class="mc-tags">${l.qty > 1 ? `<span class="mc-tag">${Number(l.qty) || 1} piezas</span>` : ""}${l.talla ? `<span class="mc-tag">Talla ${escH(l.talla)}</span>` : ""}</div></div></div>`).join("")
        : `<div class="mc-prod"><div><b>${escH(v.productos || "")}</b></div></div>`;
      const nota = notaDe(v);
      const folio = escH(v.folio || v.id);
      return `<article class="mc-card">
        <header class="mc-card__top">
          <span class="mc-estado" style="color:${e.color};border-color:${e.color}44;background:${e.color}14">${e.txt}</span>
          <span class="mc-fecha">${escH(cuando(v.fechaISO) || v.fecha || "")}</span>
          ${v.prueba ? `<span class="mc-tag">prueba</span>` : ""}
        </header>
        ${items}
        ${barraPasos(v)}
        ${nota ? `<p class="mc-nota">${nota}</p>` : ""}
        <div class="mc-folio"><span class="mc-folio__k">Número de pedido</span><b class="mc-folio__v">${folio}</b><button class="mc-folio__cp" type="button" data-folio="${folio}">Copiar</button></div>
        <footer class="mc-card__pie"><span>${v.entrega === "domicilio" ? "Envío a domicilio" : "Recoges en tienda"} · ${v.metodo === "transferencia" ? "Transferencia" : "Tarjeta"}</span><b>${dinero(v.total)}</b></footer>
      </article>`;
    }).join("");
  } catch (e) {
    cont.innerHTML = `<p class="mc-vacio">No se pudieron cargar tus pedidos. Recarga la página.</p>`;
  }
  if (location.hash === "#pedidos") document.getElementById("pedidos")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

document.addEventListener("click", e => {
  const b = e.target.closest(".mc-folio__cp");
  if (!b) return;
  navigator.clipboard?.writeText(b.dataset.folio || "");
  b.textContent = "Copiado ✓";
  setTimeout(() => { b.textContent = "Copiar"; }, 1800);
});

const $b = id => document.getElementById(id);

$b("cuentaBorrar")?.addEventListener("click", () => {
  $b("cuentaBorrarCaja").hidden = false;
  $b("cuentaBorrar").hidden = true;
  $b("cuentaBorrarTxt").focus();
});

$b("cuentaBorrarNo")?.addEventListener("click", () => {
  $b("cuentaBorrarCaja").hidden = true;
  $b("cuentaBorrar").hidden = false;
  $b("cuentaBorrarTxt").value = "";
  $b("cuentaBorrarMsg").textContent = "";
});

$b("cuentaBorrarOk")?.addEventListener("click", async () => {
  const msg = $b("cuentaBorrarMsg");
  msg.style.color = "#ff9b9b";
  if (!user) { msg.textContent = "Entra a tu cuenta para poder borrarla."; return; }
  if (esDueno(user)) { msg.textContent = "La cuenta del dueño no se puede borrar desde aquí."; return; }
  if ($b("cuentaBorrarTxt").value.trim().toUpperCase() !== "BORRAR") { msg.textContent = "Escribe BORRAR para confirmar."; return; }
  const btn = $b("cuentaBorrarOk");
  btn.disabled = true; btn.textContent = "Borrando…";
  msg.style.color = "#a8a8b0"; msg.textContent = "Borrando tus datos…";
  const fallo = txt => { btn.disabled = false; btn.textContent = "Sí, borrar mi cuenta"; msg.style.color = "#ff6b6b"; msg.textContent = txt; };
  const uid = user.uid;
  try {
    const token = await db.token();
    const r = await fetch(BORRAR_CUENTA_WEBHOOK, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: token }) }).then(x => x.json());
    if (!r || r.ok !== true) throw new Error(r?.motivo || "error");
  } catch (err) {
    fallo("No se pudo borrar. Revisa tu internet e intenta otra vez, o escríbenos por WhatsApp.");
    return;
  }
  try { await db.borrarPerfil(uid); } catch (_) { }
  try { await db.borrarMiAcceso(); }
  catch (err) {
    if ((err?.code || "").includes("requires-recent-login")) {
      fallo("Tus datos ya se borraron. Para terminar de borrar tu cuenta, cierra sesión, vuelve a entrar y dale otra vez a «Borrar mi cuenta».");
      return;
    }
    fallo("Tus datos ya se borraron, pero tu acceso no. Intenta otra vez en un momento.");
    return;
  }
  capa(`<p style="margin:0;text-align:center;font-size:17px;line-height:1.6;color:#f4f4f5"><b style="color:${LIMA}">Listo.</b> Borramos tu cuenta y tus datos.<br>Te llevamos a la tienda…</p>`);
  try { await db.logout(); } catch (_) { }
  setTimeout(() => { location.replace("index.html"); }, 2500);
});


const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const INP = "width:100%;padding:12px 14px;border-radius:11px;border:1px solid #2a2a30;background:#0e0e11;color:#f4f4f5;font-size:16px;outline:none;box-sizing:border-box;font-family:inherit";

function capa(html) {
  document.getElementById("gOv")?.remove();
  const ov = document.createElement("div");
  ov.id = "gOv";
  ov.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.78);backdrop-filter:blur(3px);z-index:10002;display:flex;align-items:center;justify-content:center;padding:20px";
  ov.innerHTML = `<div style="background:#141416;border:1px solid #26262c;border-radius:18px;max-width:420px;width:100%;padding:26px;color:#f4f4f5;max-height:92vh;overflow:auto">${html}</div>`;
  document.body.appendChild(ov);
  return ov;
}

function irA(destino) {
  const d = volverSeguro(destino);
  if (d && !/cuenta\.html$/.test(d.split("?")[0])) { location.replace(d); return true; }
  document.getElementById("gOv")?.remove();
  return false;
}

function avisoGoogle(txt) {
  const ov = capa(`<h3 style="margin:0 0 10px;font-size:20px;font-weight:800">No se pudo entrar</h3><p style="margin:0 0 18px;color:#c4c4cc;font-size:15px;line-height:1.5">${esc(txt)}</p><button type="button" id="gOk" class="btn-cta" style="width:100%;justify-content:center">Entendido</button>`);
  ov.querySelector("#gOk").onclick = () => ov.remove();
}

function errorGoogle(err) {
  const c = err?.code || "";
  if (c.includes("account-exists-with-different-credential")) return "Ese correo ya tiene cuenta con contraseña. Entra con tu correo y contraseña.";
  if (c.includes("network-request-failed")) return "Sin conexión. Revisa tu internet e intenta de nuevo.";
  if (c.includes("user-disabled")) return "Esta cuenta está desactivada. Escríbenos por WhatsApp.";
  return "Google no pudo confirmar tu cuenta. Intenta de nuevo o entra con tu correo.";
}

function completarDatos(u, perfil, destino) {
  const nombre = perfil?.nombre || u.nombre || "";
  const ov = capa(`
    <h3 style="margin:0 0 6px;font-size:21px;font-weight:800">¡Ya casi!</h3>
    <p style="margin:0 0 18px;color:#9a9aa2;font-size:14.5px;line-height:1.5">Entraste con Google como <b style="color:#f4f4f5">${esc(u.email)}</b>. Para tus pedidos solo nos faltan estos datos.</p>
    <label style="display:block;font-size:13px;color:#9a9aa2;margin:0 0 6px">Tu nombre</label>
    <input id="gNombre" style="${INP};margin-bottom:12px" autocomplete="name" maxlength="80" value="${esc(nombre)}">
    <label style="display:block;font-size:13px;color:#9a9aa2;margin:0 0 6px">Tu WhatsApp</label>
    <div style="margin-bottom:12px">${campoTelefono("gTel", INP)}</div>
    <label style="display:block;font-size:13px;color:#9a9aa2;margin:0 0 6px">Tu fecha de nacimiento</label>
    <input id="gNac" type="date" style="${INP};margin-bottom:6px" max="${new Date().toISOString().slice(0, 10)}" value="${esc(perfil?.nacimiento || "")}">
    <p style="margin:0 0 10px;color:#6b6b73;font-size:12.5px">Necesitas tener ${EDAD_MINIMA} años o más.</p>
    <div id="gErr" role="alert" style="color:#ff6b6b;font-size:13px;min-height:18px;margin-bottom:8px"></div>
    <button type="button" id="gListo" class="btn-cta" style="width:100%;justify-content:center">Listo</button>
    <button type="button" id="gSalir" style="width:100%;margin-top:10px;background:none;border:none;color:#9a9aa2;font-size:14px;text-decoration:underline;cursor:pointer;font-family:inherit">Cancelar y salir</button>`);
  conectarTelefono(ov, "gTel", perfil?.telefono || "");
  const q = s => ov.querySelector(s);
  q("#gSalir").onclick = async () => {
    if (!perfil) { try { await db.borrarMiAcceso(); } catch (_) {} }
    await db.logout().catch(() => {});
    ov.remove();
  };
  q("#gListo").onclick = async () => {
    const err = q("#gErr"); err.textContent = "";
    const nom = q("#gNombre").value.trim();
    const tel = leerTelefono(ov, "gTel");
    const nac = q("#gNac").value;
    if (nom.length < 2) { err.textContent = "Pon tu nombre."; return; }
    if (!tel.ok) { err.textContent = tel.error; return; }
    if (!nac) { err.textContent = "Pon tu fecha de nacimiento."; return; }
    const anios = edadDe(nac);
    if (!(anios >= 0) || anios > 110) { err.textContent = "Revisa tu fecha de nacimiento."; return; }
    const b = q("#gListo"); b.disabled = true; b.textContent = "Guardando…";
    if (anios < EDAD_MINIMA) {
      try { await db.borrarMiAcceso(); } catch (_) {}
      await db.logout().catch(() => {});
      ov.remove();
      avisoGoogle(`Para tener cuenta en Casa Norco necesitas tener ${EDAD_MINIMA} años o más.`);
      return;
    }
    try {
      const ahora = new Date().toISOString();
      await db.guardarPerfil(u.uid, { nombre: nom, telefono: tel.valor, nacimiento: nac, email: u.email, google: true, ...(perfil?.creado ? {} : { creado: ahora }), actualizado: ahora });
      if (!irA(destino)) { if (user) loadPerfil(user.uid); }
    } catch (e) {
      b.disabled = false; b.textContent = "Listo";
      err.textContent = "No se pudo guardar. Intenta de nuevo.";
    }
  };
}

async function procesarGoogle() {
  capa(`<p style="margin:0;text-align:center;font-size:16px;color:#d4d4d8">Entrando con Google…</p>`);
  const r = leerRegreso();
  if (r.error) {
    document.getElementById("gOv")?.remove();
    if (r.error === "estado") avisoGoogle("La entrada con Google no se completó. Intenta de nuevo desde el botón Entrar.");
    return;
  }
  let u;
  try { u = await db.entrarConGoogle(r.idToken); }
  catch (e) { document.getElementById("gOv")?.remove(); avisoGoogle(errorGoogle(e)); return; }
  const perfil = await db.getPerfil(u.uid).catch(() => null);
  if (!perfil?.telefono || !perfil?.nacimiento) { completarDatos(u, perfil, r.volver); return; }
  irA(r.volver);
}

if (vieneDeGoogle()) procesarGoogle();
