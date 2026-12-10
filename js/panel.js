import { db, cambioDeStock } from "./db.js?v=42";
import { DUENOS } from "./config.js?v=42";
import { escH } from "./catalogo.js?v=42";

let estadCargadas = false;
function abrirEstad() {
  if (estadCargadas) return;
  estadCargadas = true;
  import("./estadisticas.js?v=42").then(m => m.pintarEstadisticas(db)).catch(() => { estadCargadas = false; });
}

const $ = s => document.querySelector(s);
const money = n => "$" + Number(n || 0).toLocaleString("es-MX");
const LIMA = "#c6f032";

const TAXONOMIA = {
  "Bicicletas": ["Montaña", "Gravel", "Ruta", "Urbana", "Eléctrica", "Niños"],
  "Accesorios": ["Cascos", "Lentes", "Ropa", "Componentes", "Refacciones", "Nutrición"]
};
const MAX_BYTES = 950000;

let productos = [];
let ventas = null;
let mayoreo = [];
let clientes = null;
let inicializado = false;
let fotosActuales = [];
let vtFiltro = "por_cobrar";
let vtTocado = false;
let vtBusca = "";

const esDueno = u => !!u && DUENOS.includes((u.email || "").toLowerCase());

db.onAuth(user => {
  if (!user) { window.location.replace("admin.html"); return; }
  if (!esDueno(user)) { window.location.replace("index.html"); return; }
  $("#loader").hidden = true;
  $("#dash").hidden = false;
  arrancarDash();
});

$("#logout").onclick = async () => { await db.logout(); window.location.replace("admin.html"); };

const SECCIONES = {
  hoy: { sel: "#secHoy", titulo: "Hoy" },
  ventas: { sel: "#secVentas", titulo: "Ventas" },
  productos: { sel: "#secProductos", titulo: "Inventario" },
  clientes: { sel: "#secClientes", titulo: "Clientes" },
  mayoreo: { sel: "#secMayoreo", titulo: "Mayoreo" },
  estad: { sel: "#secEstad", titulo: "Estadísticas" },
  asistente: { sel: "#secAsistente", titulo: "Asistente" }
};
const esAncho = () => window.matchMedia("(min-width: 1000px)").matches;

function abrirNav() { $("#pnav").classList.add("abierta"); $("#pnavFondo").hidden = false; $("#pnavBtn").classList.add("on"); }
function cerrarNav() { $("#pnav").classList.remove("abierta"); $("#pnavFondo").hidden = true; $("#pnavBtn").classList.remove("on"); }

function mostrarSeccion(sec) {
  if (!SECCIONES[sec]) sec = "hoy";
  for (const [k, s] of Object.entries(SECCIONES)) $(s.sel).hidden = k !== sec;
  document.querySelectorAll(".pnav__item").forEach(b => b.classList.toggle("on", b.dataset.sec === sec));
  $("#secTitulo").textContent = SECCIONES[sec].titulo;
  if (!esAncho()) cerrarNav();
  window.scrollTo({ top: 0, behavior: "instant" });
  if (sec === "clientes") cargarClientes();
  if (sec === "mayoreo") cargarMayoreo();
  if (sec === "estad" || sec === "asistente") abrirEstad();
}

$("#pnavBtn").addEventListener("click", () => ($("#pnav").classList.contains("abierta") ? cerrarNav() : abrirNav()));
$("#pnavFondo").addEventListener("click", cerrarNav);
document.addEventListener("keydown", e => { if (e.key === "Escape") cerrarNav(); });
window.addEventListener("resize", () => { if (esAncho()) cerrarNav(); });
document.querySelectorAll(".pnav__item[data-sec]").forEach(b => b.addEventListener("click", () => {
  if (b.dataset.sec === "agregar") { mostrarSeccion("productos"); nuevo(); return; }
  mostrarSeccion(b.dataset.sec);
}));

async function arrancarDash() {
  if (inicializado) return;
  inicializado = true;
  mostrarSeccion("hoy");
  saludo();
  db.onProducts(list => { productos = list; render(); pintarHoyBusqueda(); pintarHoy(); });
  db.onVentas(list => { ventas = list; pintarVentas(); pintarHoy(); }, err => {
    ventas = [];
    $("#ventasBody").innerHTML = `<p class="st-error">No se pudieron leer las ventas (${escH(err?.code || err?.message || "error")}). Si dice <b>permission-denied</b>, falta publicar las reglas nuevas de Firebase.</p>`;
    pintarHoy();
  });
  cargarMayoreo();
}

function saludo() {
  const h = new Date().getHours();
  $("#hoySaludo").textContent = h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

const norm = t => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
function buscar(q, lista) {
  const palabras = norm(q).trim().split(/\s+/).filter(Boolean);
  return lista.filter(p => {
    const t = norm([p.nombre, p.marca, p.categoria, p.subcategoria, p.seminuevo ? "usado" : "", (p.tallas || []).map(x => "talla " + x.talla).join(" ")].join(" "));
    return palabras.every(w => t.includes(w));
  });
}

function stockPill(s) {
  s = Number(s || 0);
  if (s <= 0) return `<span class="stock-pill" style="color:#ff8a8e">Agotado</span>`;
  if (s <= 2) return `<span class="stock-pill" style="color:#f0b429">${s} · quedan pocos</span>`;
  return `<span class="stock-pill">${s} en tienda</span>`;
}

function controlesStock(p) {
  const caja = (talla, n) => `
    <span class="p-talla${n <= 0 ? " p-talla--cero" : ""}">
      <b>${escH(talla)}</b>
      <button type="button" class="p-mm" data-stock="-1" data-id="${escH(p.id)}" data-talla="${escH(talla)}" aria-label="Quitar una ${escH(talla)}"${n <= 0 ? " disabled" : ""}>−</button>
      <span class="p-talla__n">${n}</span>
      <button type="button" class="p-mm" data-stock="1" data-id="${escH(p.id)}" data-talla="${escH(talla)}" aria-label="Agregar una ${escH(talla)}">+</button>
    </span>`;
  if (p.tallaTipo === "tallas" && Array.isArray(p.tallas) && p.tallas.length)
    return `<div class="p-tallas">${p.tallas.map(t => caja(t.talla, Number(t.stock || 0))).join("")}</div>`;
  return `<div class="p-tallas">${caja("Piezas", Number(p.stock || 0))}</div>`;
}

function filaInv(p) {
  return `<div class="inv" data-fila="${escH(p.id)}">
    <img class="p-thumb" src="${escH(p.imagen || "")}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
    <div class="inv__info">
      <b>${escH(p.nombre)}</b>
      <span>${escH(p.marca || "")} · ${escH(p.subcategoria || p.categoria || "")} · ${money(p.precio)}</span>
      <div class="inv__tags">
        <span class="inv-stock">${stockPill(p.stock)}</span>
        ${p.seminuevo ? `<span class="inv__tag inv__tag--lima">USADO</span>` : ""}
        ${p.preventa ? `<span class="inv__tag">PREVENTA</span>` : ""}
        ${p.oculto ? `<span class="inv__tag">OCULTO</span>` : ""}
      </div>
    </div>
    <div class="p-actions">
      <button type="button" class="edit-a" data-edit="${escH(p.id)}">Editar</button>
      <button type="button" class="del-a" data-del="${escH(p.id)}">Borrar</button>
    </div>
    ${controlesStock(p)}
  </div>`;
}

function render() {
  const visibles = productos.filter(p => !p.oculto);
  $("#stTotal").textContent = visibles.length;
  $("#stStock").textContent = visibles.reduce((a, p) => a + Number(p.stock || 0), 0);
  $("#stOut").textContent = visibles.filter(p => Number(p.stock || 0) <= 0).length;
  const q = ($("#pBuscar")?.value || "").trim();
  const lista = q ? buscar(q, productos) : productos;
  $("#pList").innerHTML = lista.length
    ? lista.map(filaInv).join("")
    : q ? sinResultado(q) : `<p class="st-vacio">Sin productos. Agrega el primero.</p>`;
}

function sinResultado(q) {
  return `<div class="p-nohay"><p>No encontré «${escH(q)}». Prueba con la marca o el tipo.</p><p>¿Es un producto nuevo?</p><button type="button" class="btn" data-agregar="${escH(q)}">+ Agregar producto</button></div>`;
}

function pintarHoyBusqueda() {
  const caja = $("#hoyRes");
  const q = ($("#hoyBuscar")?.value || "").trim();
  if (!caja) return;
  if (!q) { caja.innerHTML = ""; return; }
  const hallados = buscar(q, productos);
  caja.innerHTML = hallados.length
    ? hallados.slice(0, 8).map(filaInv).join("") + (hallados.length > 8 ? `<p class="p-ayuda">Hay ${hallados.length}. Escribe más para encontrarlo.</p>` : "")
    : sinResultado(q);
}

let esperaHoy, esperaInv;
$("#hoyBuscar").addEventListener("input", () => { clearTimeout(esperaHoy); esperaHoy = setTimeout(pintarHoyBusqueda, 150); });
$("#pBuscar").addEventListener("input", () => { clearTimeout(esperaInv); esperaInv = setTimeout(render, 150); });

const colaStock = new Map();
document.addEventListener("click", e => {
  const b = e.target.closest("[data-stock]");
  if (!b) return;
  const p = productos.find(x => x.id === b.dataset.id);
  if (!p) return;
  const paso = Number(b.dataset.stock);
  const talla = b.dataset.talla === "Piezas" ? "" : b.dataset.talla;
  const pintar = () => document.querySelectorAll(`[data-fila="${CSS.escape(p.id)}"]`).forEach(f => {
    f.querySelector(".p-tallas").outerHTML = controlesStock(p);
    const s = f.querySelector(".inv-stock"); if (s) s.innerHTML = stockPill(p.stock);
  });
  Object.assign(p, cambioDeStock(p, talla, paso));
  pintar();
  const antes = colaStock.get(p.id) || Promise.resolve();
  const ahora = antes.then(() => db.ajustarStock(p.id, talla, paso))
    .then(real => { Object.assign(p, real); pintar(); toast(`${escH(p.nombre)}: ${talla ? "talla " + escH(talla) + " · " : ""}quedan <b>${p.stock}</b>`); })
    .catch(() => { Object.assign(p, cambioDeStock(p, talla, -paso)); pintar(); toast("No se pudo guardar. Revisa tu internet."); });
  colaStock.set(p.id, ahora);
});

document.addEventListener("click", e => {
  const b = e.target.closest("[data-agregar]");
  if (!b) return;
  mostrarSeccion("productos");
  nuevo();
  $("#pNombre").value = b.dataset.agregar;
});

const hoyISO = () => new Date().toDateString();
function pintarHoy() {
  const cuerpo = $("#hoyBody");
  if (!cuerpo) return;
  const vs = (ventas || []).filter(v => !v.prueba);
  const transfirieron = vs.filter(v => v.estado === "por_cobrar" && v.avisoTransferencia).length;
  const cobrar = vs.filter(v => v.estado === "por_cobrar" && !v.avisoTransferencia).length;
  const entregar = vs.filter(v => v.estado === "pagada").length;
  const solicitudes = mayoreo.filter(s => s.estado === "pendiente").length;
  const agotados = productos.filter(p => !p.oculto && Number(p.stock || 0) <= 0).length;
  const cobradas = vs.filter(v => ["pagada", "entregada"].includes(v.estado));
  const fecha = v => new Date(v.confirmada || v.fechaISO || 0);
  const hoy = cobradas.filter(v => fecha(v).toDateString() === hoyISO());
  const ahora = new Date();
  const mes = cobradas.filter(v => { const d = fecha(v); return d.getMonth() === ahora.getMonth() && d.getFullYear() === ahora.getFullYear(); });
  const suma = arr => arr.reduce((a, v) => a + Number(v.total || 0), 0);
  const caja = (n, titulo, sub, ir, urge) => `
    <button type="button" class="hoy__caja${urge && n ? " hoy__caja--urge" : ""}" data-ir="${ir}">
      <span class="hoy__n">${n}</span><span class="hoy__t">${titulo}</span><span class="hoy__s">${sub}</span>
    </button>`;
  const listo = !transfirieron && !cobrar && !entregar && !solicitudes;
  const meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  cuerpo.innerHTML = `
    <div class="hoy__dinero">
      <div class="hoy__d"><span>Cobrado hoy</span><b>${money(suma(hoy))}</b><small>${hoy.length} ${hoy.length === 1 ? "venta" : "ventas"}</small></div>
      <div class="hoy__d"><span>Cobrado en ${meses[ahora.getMonth()]}</span><b>${money(suma(mes))}</b><small>${mes.length} ${mes.length === 1 ? "venta" : "ventas"}</small></div>
    </div>
    <p class="hoy__ok${listo ? " hoy__ok--listo" : ""}">${ventas === null ? "Cargando ventas…" : listo ? "✓ Todo al día. No tienes nada pendiente." : "Esto es lo que tienes pendiente:"}</p>
    <div class="hoy__grid">
      ${caja(transfirieron, "Dicen que ya transfirieron", "revisa tu banco y confírmalo", "ventas:por_cobrar", true)}
      ${caja(cobrar, "Falta que paguen", cobrar === 1 ? "pedido apartado" : "pedidos apartados", "ventas:por_cobrar", false)}
      ${caja(entregar, "Por entregar", entregar === 1 ? "pedido pagado" : "pedidos pagados", "ventas:pagada", true)}
      ${caja(solicitudes, "Mayoreo por revisar", solicitudes === 1 ? "solicitud nueva" : "solicitudes nuevas", "mayoreo", true)}
      ${caja(agotados, "Agotados", "no se pueden comprar", "productos", false)}
    </div>`;
  const pend = vs.filter(v => ["por_cobrar", "pagada"].includes(v.estado)).length;
  const chip = $("#pnavVentas"); chip.textContent = pend; chip.hidden = !pend;
  const chipM = $("#pnavMayoreo"); chipM.textContent = solicitudes; chipM.hidden = !solicitudes;
}

document.addEventListener("click", e => {
  const ir = e.target.closest("[data-ir]");
  if (!ir) return;
  const [sec, tab] = ir.dataset.ir.split(":");
  mostrarSeccion(sec);
  if (tab) { vtFiltro = tab; vtTocado = true; pintarVentas(); }
});

const VT_ESTADO = {
  por_cobrar: { etq: "Falta que pague", color: "#f7d154" },
  pagada: { etq: "Pagado · por entregar", color: "#6fa8ff" },
  entregada: { etq: "Terminado", color: LIMA },
  cancelada: { etq: "Cancelado", color: "#ff8a8e" }
};

function vtCuando(iso) {
  const d = new Date(iso || 0);
  if (!d.getTime()) return "";
  const h = d.getHours() % 12 || 12;
  const ampm = d.getHours() >= 12 ? "pm" : "am";
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const dia = d.toDateString() === hoyISO() ? "hoy" : `${d.getDate()} ${meses[d.getMonth()]}`;
  return `${dia} · ${h}:${String(d.getMinutes()).padStart(2, "0")} ${ampm}`;
}

function vence(v) {
  const t = new Date(v.vence || 0).getTime();
  if (!t) return "";
  const min = Math.round((t - Date.now()) / 60000);
  if (min <= 0) return "Ya venció: se cancela sola en menos de una hora";
  if (min < 60) return `Se cancela sola en ${min} min si no paga`;
  const h = Math.round(min / 60);
  return `Se cancela sola en ${h} ${h === 1 ? "hora" : "horas"} si no paga`;
}

function vtFoto(l) {
  const p = productos.find(x => x.id === l.id);
  const src = [l.imagen, p?.imagen].find(x => x) || "";
  return src ? `<img class="vt-foto" src="${escH(src)}" alt="" loading="lazy">` : `<div class="vt-foto vt-foto--vacia"></div>`;
}

function vtWhats(v) {
  const num = String(v.telefono || "").replace(/\D/g, "");
  if (num.length < 10) return "";
  const conLada = num.length === 10 ? "52" + num : num;
  const folio = v.folio || v.id;
  const que = v.estado === "por_cobrar"
    ? `Hola ${v.cliente || ""}, te escribo de Casa Norco por tu pedido ${folio}. ¿Ya pudiste hacer la transferencia?`
    : v.estado === "pagada"
      ? `Hola ${v.cliente || ""}, te escribo de Casa Norco: tu pedido ${folio} ya está ${v.entrega === "domicilio" ? "listo para enviarse" : "listo para que pases por él"}.`
      : `Hola ${v.cliente || ""}, te escribo de Casa Norco por tu pedido ${folio}.`;
  return `<a class="btn btn--ghost" href="https://wa.me/${conLada}?text=${encodeURIComponent(que)}" target="_blank" rel="noopener">WhatsApp</a>`;
}

function vtFila(v) {
  const est = VT_ESTADO[v.estado] || VT_ESTADO.pagada;
  let lineas = [];
  try { lineas = JSON.parse(v.lineas || "[]"); } catch { }
  const prods = lineas.length
    ? lineas.map(l => `<div class="vt-prod">${vtFoto(l)}<div><b>${escH(l.nombre || l.id)}</b><div class="vt-pills">${Number(l.qty) > 1 ? `<span class="vt-pill">${Number(l.qty)} piezas</span>` : ""}${l.talla ? `<span class="vt-pill">Talla ${escH(l.talla)}</span>` : ""}${l.precio ? `<span class="vt-pill">${money(l.precio)} c/u</span>` : ""}</div></div></div>`).join("")
    : `<div class="vt-prod"><div><b>${escH(v.productos || "sin detalle")}</b></div></div>`;
  const dir = v.entrega === "domicilio"
    ? `<div class="vt-envio"><span class="vt-envio__k">Mandar a:</span><span>${escH(v.direccion || "sin dirección")}</span>${v.direccion ? `<button type="button" class="vt-copiar" data-copiar="${encodeURIComponent(v.direccion)}">Copiar</button>` : ""}</div>`
    : `<div class="vt-envio"><span class="vt-envio__k">Pasa a recogerlo a la tienda</span></div>`;
  const urge = v.estado === "por_cobrar" && v.avisoTransferencia;
  const notas = [];
  if (urge) notas.push(`<p class="vt-nota vt-nota--lima">💸 Dice que ya transfirió (${escH(vtCuando(v.avisoTransferencia))}). Revisa tu banco: si llegó, dale a <b>Ya me pagó</b>.</p>`);
  if (v.estado === "por_cobrar" && vence(v)) notas.push(`<p class="vt-nota">⏳ ${vence(v)}.</p>`);
  if (v.estado === "cancelada" && v.motivo) notas.push(`<p class="vt-nota">${escH(v.motivo)}${v.stockPendiente ? ` · ⚠️ Regresa a mano: ${escH(v.stockPendiente)}` : ""}</p>`);
  const id = escH(v.id);
  const acciones = {
    por_cobrar: `<button type="button" class="btn" data-vt-pagada="${id}">✓ Ya me pagó</button>${vtWhats(v)}<button type="button" class="btn btn--danger" data-vt-cancelar="${id}">No pagó · cancelar</button>`,
    pagada: `<button type="button" class="btn" data-vt-entregada="${id}">${v.entrega === "domicilio" ? "✓ Ya lo mandé" : "✓ Ya lo recogió"}</button>${vtWhats(v)}<button type="button" class="btn btn--danger" data-vt-cancelar="${id}">Cancelar y regresar piezas</button>`,
    entregada: `<button type="button" class="btn btn--ghost" data-vt-regresar="${id}">↩ Regresar a por entregar</button>${vtWhats(v)}`,
    cancelada: vtWhats(v)
  }[v.estado] || "";
  return `<article class="vt-card${urge ? " vt-card--urge" : ""}${v.estado === "cancelada" ? " vt-card--cancelada" : ""}">
    <header class="vt-card__top">
      <span class="vt-estado" style="color:${est.color};border-color:${est.color}55;background:${est.color}14">${urge ? "Validar pago" : est.etq}</span>
      <span class="vt-cuando">${escH(vtCuando(v.fechaISO))}</span>
      ${v.prueba ? `<span class="vt-pill">prueba</span>` : ""}
      ${v.mayorista ? `<span class="vt-pill vt-pill--lima">mayorista</span>` : ""}
      <b class="vt-total">${money(v.total)}</b>
    </header>
    ${prods}
    <div class="vt-quien"><b>${escH(v.cliente || v.clienteEmail || "Sin nombre")}</b>${v.telefono ? `<span>${escH(v.telefono)}</span>` : ""}${v.clienteEmail ? `<span>${escH(v.clienteEmail)}</span>` : ""}</div>
    ${dir}
    <div class="vt-folio"><span class="vt-folio__k">Pedido</span><b class="vt-folio__v">${escH(v.folio || v.id)}</b><span class="vt-folio__m">${v.metodo === "transferencia" ? "Transferencia" : "Tarjeta · Mercado Pago"}</span></div>
    ${notas.join("")}
    ${acciones ? `<div class="vt-acciones">${acciones}</div>` : ""}
  </article>`;
}

function pintarVentas() {
  const cuerpo = $("#ventasBody");
  if (!cuerpo || ventas === null) return;
  const todas = ventas.filter(v => v.estado !== "procesando");
  const cuenta = e => todas.filter(v => v.estado === e).length;
  $("#vtNumCobrar").textContent = cuenta("por_cobrar");
  $("#vtNumPagadas").textContent = cuenta("pagada");
  $("#vtNumEntregadas").textContent = cuenta("entregada");
  $("#vtNumCanceladas").textContent = cuenta("cancelada");
  if (!vtTocado) vtFiltro = cuenta("por_cobrar") ? "por_cobrar" : cuenta("pagada") ? "pagada" : "entregada";
  document.querySelectorAll(".vt-tab").forEach(t => t.classList.toggle("on", t.dataset.vt === vtFiltro));

  if (vtBusca) {
    const q = norm(vtBusca).replace(/\s/g, "");
    const dig = q.replace(/\D/g, "");
    const hallados = todas.filter(v =>
      norm(v.folio || v.id).replace(/\s/g, "").includes(q) ||
      norm(v.cliente).includes(norm(vtBusca)) ||
      norm(v.clienteEmail).includes(norm(vtBusca)) ||
      (dig.length >= 4 && String(v.telefono || "").replace(/\D/g, "").includes(dig)));
    cuerpo.innerHTML = hallados.length
      ? `<div class="vt-aviso">Encontré <b>${hallados.length}</b> ${hallados.length === 1 ? "pedido" : "pedidos"} con «${escH(vtBusca)}».</div>` + hallados.map(vtFila).join("")
      : `<div class="vt-aviso vt-aviso--malo">No hay ningún pedido con «${escH(vtBusca)}». Si alguien te dio ese número, <b>no es un pedido real</b> de tu tienda.</div>`;
    return;
  }
  let lista = todas.filter(v => v.estado === vtFiltro);
  if (vtFiltro === "por_cobrar") lista = [...lista].sort((a, b) => (b.avisoTransferencia ? 1 : 0) - (a.avisoTransferencia ? 1 : 0));
  const AVISOS = {
    por_cobrar: "Ya apartaron sus piezas pero <b>todavía no te pagan</b>. Cuando te llegue el dinero dale a <b>Ya me pagó</b>. Si no pagan a tiempo, el pedido se cancela solo y las piezas regresan a la tienda.",
    pagada: "Ya te pagaron: <b>falta entregarlos</b>. Cuando lo recojan o lo mandes, dale al botón y pasa a Terminadas.",
    entregada: "Pedidos cerrados: pagados y entregados.",
    cancelada: "Pedidos cancelados. Las piezas ya regresaron al inventario."
  };
  const VACIO = {
    por_cobrar: "Todo al corriente: nadie te debe nada.",
    pagada: "No tienes nada pendiente de entregar.",
    entregada: "Todavía no has terminado ningún pedido.",
    cancelada: "No hay pedidos cancelados."
  };
  if (!lista.length) { cuerpo.innerHTML = `<p class="st-vacio">${VACIO[vtFiltro]}</p>`; return; }
  const total = lista.reduce((a, v) => a + Number(v.total || 0), 0);
  cuerpo.innerHTML = `<div class="vt-aviso">${AVISOS[vtFiltro]}</div><p class="vt-resumen">${lista.length} ${lista.length === 1 ? "pedido" : "pedidos"} · ${money(total)}</p>` + lista.map(vtFila).join("");
}

document.addEventListener("input", e => {
  if (e.target.id !== "vtBuscar") return;
  vtBusca = e.target.value.trim();
  pintarVentas();
});

function cambioAjeno(err) {
  if (String(err?.message || "").startsWith("CAMBIO:")) { toast("Este pedido cambió mientras lo veías. Ya se actualizó la lista."); return true; }
  return false;
}

document.addEventListener("click", async e => {
  const tab = e.target.closest("[data-vt]");
  if (tab) { vtFiltro = tab.dataset.vt; vtTocado = true; pintarVentas(); return; }

  const cop = e.target.closest("[data-copiar]");
  if (cop) {
    try { await navigator.clipboard.writeText(decodeURIComponent(cop.dataset.copiar)); cop.textContent = "¡Copiada!"; setTimeout(() => { cop.textContent = "Copiar"; }, 1600); }
    catch { toast("No se pudo copiar"); }
    return;
  }

  const boton = e.target.closest("[data-vt-pagada],[data-vt-entregada],[data-vt-regresar],[data-vt-cancelar]");
  if (!boton) return;
  const antes = boton.textContent;
  const id = boton.dataset.vtPagada || boton.dataset.vtEntregada || boton.dataset.vtRegresar || boton.dataset.vtCancelar;
  const v = (ventas || []).find(x => x.id === id);
  try {
    if (boton.dataset.vtPagada) {
      if (!confirm(`¿Ya te llegó el dinero del pedido ${v?.folio || id} (${money(v?.total)})?\n\nPasa a Por entregar.`)) return;
      boton.disabled = true; boton.textContent = "Guardando…";
      await db.marcarVentaPagada(id);
      toast("Pedido marcado como pagado");
    } else if (boton.dataset.vtEntregada) {
      boton.disabled = true; boton.textContent = "Guardando…";
      await db.marcarVentaEntregada(id);
      toast("Listo · pasó a Terminadas");
    } else if (boton.dataset.vtRegresar) {
      boton.disabled = true; boton.textContent = "Regresando…";
      await db.regresarVenta(id);
      vtFiltro = "pagada"; vtTocado = true;
      toast("El pedido regresó a Por entregar");
    } else {
      const pagada = v?.estado === "pagada";
      if (!confirm(pagada
        ? `¿Cancelar el pedido ${v?.folio || id}?\n\nYa estaba pagado: si cancelas, devuélvele el dinero al cliente. Las piezas regresan al inventario.`
        : `¿Cancelar el pedido ${v?.folio || id}?\n\nLas piezas apartadas regresan al inventario.`)) return;
      boton.disabled = true; boton.textContent = "Cancelando…";
      const r = await db.cancelarVenta(id, pagada ? "Lo canceló el dueño (ya estaba pagado)" : "No pagó · lo canceló el dueño");
      toast(r.faltan?.length ? `Cancelado. ⚠️ Regresa a mano: ${escH(r.faltan.join(", "))}` : `Pedido cancelado · ${r.devueltos} ${r.devueltos === 1 ? "pieza regresó" : "piezas regresaron"} al inventario`);
    }
  } catch (err) {
    boton.disabled = false; boton.textContent = antes;
    if (!cambioAjeno(err)) toast("No se pudo guardar. Revisa tu internet.");
  }
});

async function cargarClientes() {
  const cont = $("#clientesBody");
  if (clientes === null) {
    cont.innerHTML = `<p class="st-vacio">Cargando…</p>`;
    try { clientes = await db.listarClientes(); }
    catch (err) {
      cont.innerHTML = `<p class="st-error">No se pudieron leer los clientes (${escH(err?.code || "error")}). Si dice <b>permission-denied</b>, falta publicar las reglas nuevas de Firebase.</p>`;
      return;
    }
  }
  pintarClientes();
}

function pintarClientes() {
  const cont = $("#clientesBody");
  if (!cont || !clientes) return;
  const q = norm($("#clBuscar")?.value || "");
  const may = Object.fromEntries(mayoreo.map(s => [s.uid, s.estado]));
  const compras = uid => (ventas || []).filter(v => v.clienteUid === uid && ["pagada", "entregada"].includes(v.estado));
  let lista = clientes.filter(c => !q || norm([c.nombre, c.email, c.telefono].join(" ")).includes(q) || String(c.telefono || "").replace(/\D/g, "").includes(q.replace(/\D/g, "") || "~"));
  lista = lista.sort((a, b) => String(b.actualizado || b.creado || "").localeCompare(String(a.actualizado || a.creado || "")));
  if (!lista.length) { cont.innerHTML = `<p class="st-vacio">${clientes.length ? "No hay clientes con esa búsqueda." : "Todavía no hay clientes con cuenta."}</p>`; return; }
  cont.innerHTML = `<p class="vt-resumen">${clientes.length} ${clientes.length === 1 ? "cliente con cuenta" : "clientes con cuenta"}</p>` + lista.map(c => {
    const cs = compras(c.uid);
    const gastado = cs.reduce((a, v) => a + Number(v.total || 0), 0);
    const num = String(c.telefono || "").replace(/\D/g, "");
    const wa = num.length >= 10 ? `https://wa.me/${num.length === 10 ? "52" + num : num}` : "";
    const ini = (c.nombre || c.email || "?").trim().charAt(0).toUpperCase();
    return `<div class="cl-card">
      <span class="cl-ini">${escH(ini)}</span>
      <div>
        <b>${escH(c.nombre || "Sin nombre")}</b>
        <span class="cl-sub">${escH(c.email || "")}${c.telefono ? " · " + escH(c.telefono) : ""}</span>
        <div class="cl-datos">
          <span class="vt-pill">${cs.length} ${cs.length === 1 ? "compra" : "compras"}${gastado ? " · " + money(gastado) : ""}</span>
          ${may[c.uid] === "aprobado" ? `<span class="vt-pill vt-pill--lima">mayorista</span>` : may[c.uid] === "pendiente" ? `<span class="vt-pill">mayoreo por revisar</span>` : ""}
          ${c.google ? `<span class="vt-pill">entra con Google</span>` : ""}
          ${c.ciudad ? `<span class="vt-pill">${escH(c.ciudad)}</span>` : ""}
        </div>
        ${wa ? `<div class="cl-acc"><a class="btn btn--ghost" href="${wa}" target="_blank" rel="noopener">WhatsApp</a></div>` : ""}
      </div>
    </div>`;
  }).join("");
}
$("#clBuscar").addEventListener("input", pintarClientes);

async function cargarMayoreo() {
  const cont = $("#mayoreoList");
  try { mayoreo = await db.listarMayoreo(); } catch (_) { mayoreo = []; }
  pintarHoy();
  if (!cont) return;
  if (!mayoreo.length) { cont.innerHTML = `<p class="st-vacio">Sin solicitudes todavía.</p>`; return; }
  const orden = { pendiente: 0, aprobado: 1, rechazado: 2 };
  const lista = [...mayoreo].sort((a, b) => (orden[a.estado] ?? 3) - (orden[b.estado] ?? 3));
  const color = e => e === "aprobado" ? LIMA : e === "rechazado" ? "#ff8a8e" : "#f7d154";
  const etq = { pendiente: "Por revisar", aprobado: "Aprobado", rechazado: "Rechazado" };
  cont.innerHTML = lista.map(s => `
    <div class="my-card">
      <div><b>${escH(s.nombre || s.email || s.uid)}</b><small>${escH(s.email || "")} · <span style="color:${color(s.estado)};font-weight:700">${etq[s.estado] || escH(s.estado)}</span></small></div>
      <div class="my-acc">
        ${s.estado !== "aprobado" ? `<button type="button" class="btn" data-aprobar="${escH(s.uid)}">Aprobar</button>` : ""}
        ${s.estado !== "rechazado" ? `<button type="button" class="btn btn--ghost" data-rechazar="${escH(s.uid)}">Rechazar</button>` : ""}
      </div>
    </div>`).join("");
}

document.addEventListener("click", async e => {
  const ap = e.target.closest("[data-aprobar]");
  const re = e.target.closest("[data-rechazar]");
  if (!ap && !re) return;
  const btn = ap || re;
  const uid = btn.dataset.aprobar || btn.dataset.rechazar;
  btn.disabled = true; const o = btn.textContent; btn.textContent = "…";
  try { await db.resolverMayoreo(uid, !!ap); await cargarMayoreo(); toast(ap ? "Mayorista aprobado" : "Solicitud rechazada"); }
  catch (err) { btn.disabled = false; btn.textContent = o; toast("No se pudo guardar, intenta otra vez"); }
});

/* ---------- subcategorías dependientes ---------- */
function poblarSub(categoria, seleccion = "") {
  const sub = $("#pSub");
  const opts = TAXONOMIA[categoria] || [];
  sub.innerHTML = `<option value="">—</option>` + opts.map(o => `<option ${o === seleccion ? "selected" : ""}>${o}</option>`).join("");
}
$("#pCategoria").addEventListener("change", e => poblarSub(e.target.value));

/* ---------- tallas ---------- */
const TALLAS = ["CH", "M", "G", "XG"];
function aplicarTallaTipo(tipo) {
  const conTallas = tipo === "tallas";
  $("#bloqueTallas").hidden = !conTallas;
  $("#bloqueUniversal").hidden = conTallas;
}
function buildTallasEditor(tallas = []) {
  const map = {};
  (tallas || []).forEach(t => { map[t.talla] = t; });
  $("#tallasEditor").innerHTML = TALLAS.map(t => {
    const on = !!map[t];
    const st = on ? (map[t].stock ?? "") : "";
    const pr = on && Number(map[t].precio) > 0 ? map[t].precio : "";
    return `<div class="talla-row" data-talla="${t}" style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
      <label style="display:flex;gap:6px;align-items:center;min-width:64px;margin:0"><input type="checkbox" class="t-on" ${on ? "checked" : ""}> <b>${t}</b></label>
      <input class="input t-stock" type="number" min="0" placeholder="stock" value="${st}" ${on ? "" : "disabled"} style="flex:1">
      <input class="input t-precio" type="number" min="0" placeholder="precio (opcional)" value="${pr}" ${on ? "" : "disabled"} style="flex:1">
    </div>`;
  }).join("");
}
$("#pTallaTipo").addEventListener("change", e => aplicarTallaTipo(e.target.value));
$("#tallasEditor").addEventListener("change", e => {
  const cb = e.target.closest(".t-on");
  if (!cb) return;
  const row = cb.closest(".talla-row");
  row.querySelector(".t-stock").disabled = !cb.checked;
  row.querySelector(".t-precio").disabled = !cb.checked;
});

/* ---------- fotos: subir + comprimir ---------- */
function comprimirImagen(file, size = 1000, calidad = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const c = document.createElement("canvas");
      c.width = size; c.height = size;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#101013";
      ctx.fillRect(0, 0, size, size);
      const escala = Math.min(size / img.width, size / img.height);
      const w = img.width * escala, h = img.height * escala;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      resolve(c.toDataURL("image/jpeg", calidad));
    };
    img.onerror = reject;
    img.src = url;
  });
}

function renderFotos() {
  $("#pFotos").innerHTML = fotosActuales.map((src, i) => `
    <div class="foto-mini">
      <img src="${src}" alt="">
      ${i === 0 ? '<span class="foto-badge">Principal</span>' : ''}
      <button type="button" class="foto-rm" data-rmfoto="${i}">✕</button>
    </div>`).join("");
}

$("#pFileBtn").onclick = () => $("#pFile").click();
$("#pFile").addEventListener("change", async e => {
  const files = [...e.target.files];
  e.target.value = "";
  for (const f of files) {
    try { fotosActuales.push(await comprimirImagen(f)); }
    catch { toast("No se pudo procesar una imagen"); }
  }
  renderFotos();
});

/* ---------- modal ---------- */
const ov = $("#modalOv");
const abrir = () => ov.classList.add("open");
const cerrar = () => ov.classList.remove("open");

function nuevo() {
  $("#modalTitle").textContent = "Nuevo producto";
  $("#prodForm").reset();
  $("#pId").value = "";
  fotosActuales = [];
  poblarSub("");
  $("#pTallaTipo").value = "universal";
  aplicarTallaTipo("universal");
  buildTallasEditor([]);
  renderFotos();
  abrir();
}
function editar(id) {
  const p = productos.find(x => x.id === id);
  if (!p) return;
  $("#modalTitle").textContent = "Editar producto";
  $("#pId").value = p.id;
  $("#pNombre").value = p.nombre;
  $("#pMarca").value = p.marca;
  $("#pCategoria").value = TAXONOMIA[p.categoria] ? p.categoria : "";
  poblarSub($("#pCategoria").value, p.subcategoria || "");
  $("#pPrecio").value = p.precio;
  $("#pStock").value = p.stock;
  $("#pUsado").checked = !!p.seminuevo;
  const tipo = p.tallaTipo === "tallas" ? "tallas" : "universal";
  $("#pTallaTipo").value = tipo;
  aplicarTallaTipo(tipo);
  buildTallasEditor(p.tallas || []);
  $("#pDesc").value = p.descripcion || "";
  $("#pSpecs").value = (p.specs || []).join("\n");
  fotosActuales = p.imagenes?.length ? [...p.imagenes] : (p.imagen ? [p.imagen] : []);
  renderFotos();
  abrir();
  db.getFotos(id).then(fotos => {
    if ($("#pId").value !== id) return;
    fotosActuales = fotos;
    renderFotos();
  }).catch(() => {});
}

$("#prodForm").addEventListener("submit", async e => {
  e.preventDefault();
  const imagenes = fotosActuales;
  if (JSON.stringify(imagenes).length > MAX_BYTES) {
    toast("Demasiadas fotos o muy pesadas. Quita alguna.");
    return;
  }
  const id = $("#pId").value;
  const tipo = $("#pTallaTipo").value === "tallas" ? "tallas" : "universal";
  const data = {
    nombre: $("#pNombre").value.trim(),
    marca: $("#pMarca").value.trim(),
    categoria: $("#pCategoria").value,
    subcategoria: $("#pSub").value,
    precio: Number($("#pPrecio").value) || 0,
    descripcion: $("#pDesc").value.trim(),
    specs: $("#pSpecs").value.split("\n").map(s => s.trim()).filter(Boolean),
    imagenes,
    imagen: imagenes[0] || "",
    tallaTipo: tipo,
    seminuevo: $("#pUsado").checked
  };
  if (tipo === "tallas") {
    const tallas = [];
    document.querySelectorAll("#tallasEditor .talla-row").forEach(row => {
      if (row.querySelector(".t-on").checked) {
        tallas.push({
          talla: row.dataset.talla,
          stock: Number(row.querySelector(".t-stock").value) || 0,
          precio: Number(row.querySelector(".t-precio").value) || 0
        });
      }
    });
    if (!tallas.length) { toast("Activa al menos una talla o cámbialo a universal."); return; }
    data.tallas = tallas;
    data.stock = tallas.reduce((a, t) => a + t.stock, 0);
  } else {
    data.tallas = [];
    data.stock = Number($("#pStock").value) || 0;
  }
  try {
    if (id) await db.updateProduct(id, data);
    else await db.addProduct(data);
    cerrar();
    toast(id ? "Producto actualizado" : "Producto agregado");
  } catch (err) { toast("Error: " + (err.message || "no se pudo guardar")); }
});

async function borrar(id) {
  const p = productos.find(x => x.id === id);
  if (!confirm(`¿Borrar "${p?.nombre}"? Esta acción no se puede deshacer.`)) return;
  try { await db.deleteProduct(id); toast("Producto borrado"); }
  catch (err) { toast("Error al borrar"); }
}

/* ---------- eventos ---------- */
$("#addBtn").onclick = nuevo;
$("#optBtn").onclick = async () => {
  if (!confirm("Optimiza las fotos de todos los productos para que la tienda cargue más rápido. ¿Continuar?")) return;
  const btn = $("#optBtn");
  btn.disabled = true;
  const original = btn.textContent;
  btn.textContent = "Optimizando…";
  try {
    const n = await db.optimizarCatalogo(hechos => { btn.textContent = `Optimizando… ${hechos}`; });
    toast(n ? `Listo: ${n} producto${n === 1 ? "" : "s"} optimizado${n === 1 ? "" : "s"}` : "Ya estaba todo optimizado");
  } catch (err) {
    toast("Error al optimizar: " + escH(err.message || "reintenta"));
  } finally {
    btn.disabled = false;
    btn.textContent = original;
  }
};
$("#modalClose").onclick = cerrar;
$("#modalCancel").onclick = cerrar;
ov.addEventListener("click", e => { if (e.target === ov) cerrar(); });
document.addEventListener("click", e => {
  const rm = e.target.closest("[data-rmfoto]");
  if (rm) { fotosActuales.splice(Number(rm.dataset.rmfoto), 1); renderFotos(); return; }
  const t = e.target.closest("[data-edit],[data-del]");
  if (!t) return;
  if (t.dataset.edit) editar(t.dataset.edit);
  else if (t.dataset.del) borrar(t.dataset.del);
});

function toast(html) {
  const t = document.createElement("div");
  t.className = "toast"; t.innerHTML = html;
  $("#toasts").appendChild(t);
  setTimeout(() => t.remove(), 3200);
}
