import { catalogoRapido, escH } from "./catalogo.js?v=41";
import { track } from "./track.js?v=41";
import { setProductos, initCart, enCarrito } from "./cart.js?v=41";
import { tieneTallas, stockTotal, precioDesde, preciosVarian, etiquetaStock } from "./tallas.js?v=41";
import { onMayoreo, precioHTML } from "./mayoreo.js?v=41";

const $ = s => document.querySelector(s);
const CAT = document.querySelector("#catalogo")?.dataset.categoria || null;
const MODO = document.querySelector("#catalogo")?.dataset.modo || "";
const MODO_SEMI = MODO === "seminuevo";
const MODO_MARCA = MODO === "marca";
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
const _q = new URLSearchParams(location.search);
const MARCA_SEL = MODO_MARCA ? norm(_q.get("m")) : "";
const deLaMarca = p => !!MARCA_SEL && norm(p.marca).startsWith(MARCA_SEL);
const base = () => MODO_MARCA ? productos.filter(deLaMarca).sort((a, b) => !!a.seminuevo - !!b.seminuevo) : MODO_SEMI ? productos.filter(p => p.seminuevo) : productos.filter(p => p.categoria === CAT && !p.seminuevo);

let productos = [];
let io;
let panelListo = false;
const _marcaURL = MODO_MARCA ? null : _q.get("marca");
let f = { sub: "Todas", marca: _marcaURL || "Todas", genero: "Todos", orden: "rel" };

function recibir(list) { productos = list.filter(p => !p.oculto); setProductos(list); render(); }
queueMicrotask(() => catalogoRapido(recibir));
onMayoreo(() => render());

function cardHTML(p) {
  const total = stockTotal(p);
  const st = etiquetaStock(total);
  const sinStock = total <= 0;
  const sized = tieneTallas(p);
  const precioTxt = (preciosVarian(p) ? "desde " : "") + precioHTML(precioDesde(p));
  const boton = sinStock
    ? `<button class="add-btn" disabled>Agotado</button>`
    : sized
      ? `<a class="add-btn" href="producto.html?id=${encodeURIComponent(p.id)}" style="display:block;text-align:center;text-decoration:none">Elegir talla</a>`
      : (enCarrito(p.id) >= total
          ? `<button class="add-btn" disabled>Máximo en carrito</button>`
          : `<button class="add-btn" data-add="${escH(p.id)}">Agregar al carrito</button>`);
  const media = p.imagen
    ? `<img src="${escH(p.imagen)}" alt="${escH(p.nombre)}" loading="lazy" decoding="async" onerror="this.style.display='none';this.parentElement.querySelector('.card__ph').style.display='block'">
       <span class="card__ph" style="display:none">📷 Sin foto aún</span>`
    : `<span class="card__ph">📷 Foto pendiente<br><small>(el dueño la sube en el panel)</small></span>`;
  const flags = [
    p.preventa ? `<span class="card__flag card__flag--pre">Preventa</span>` : "",
    p.seminuevo ? `<span class="card__flag card__flag--semi">Usado</span>` : ""
  ].join("");
  return `
    <article class="card reveal" data-id="${escH(p.id)}">
      <div class="card__media">
        <span class="card__cat">${escH(p.subcategoria || p.categoria)}</span>
        ${flags}
        ${media}
      </div>
      <div class="card__body">
        <span class="card__brand">${escH(p.marca)}</span>
        <h3 class="card__name">${escH(p.nombre)}</h3>
        <p class="card__desc">${escH(p.descripcion)}</p>
        <div class="card__foot">
          <div class="price">${precioTxt} <span>MXN</span></div>
          <span class="stock stock--${st.cls}">${st.txt}</span>
        </div>
        ${boton}
      </div>
    </article>`;
}

/* ---------- panel de filtros flotante (se construye 1 vez) ---------- */
function grupo(lbl, key, valores, abierto) {
  if (valores.length <= 2) return "";
  const opts = valores.map(v =>
    `<span class="opt" data-f="${key}" data-v="${escH(v)}">${escH(v)}</span>`).join("");
  return `<div class="acc${abierto ? " open" : ""}" data-grp="${key}">
      <button class="acc__h" type="button"><span>${lbl}</span><span class="arr">▾</span></button>
      <div class="acc__b">${opts}</div></div>`;
}

function buildPanel() {
  const cont = $("#filtros");
  if (!cont) return;
  const delaCat = base();
  const subs = ["Todas", ...new Set(delaCat.map(p => p.subcategoria).filter(Boolean))];
  const marcas = ["Todas", ...[...new Set(delaCat.map(p => p.marca).filter(Boolean))].sort((a, b) => a.localeCompare(b))];
  const generos = ["Todos", ...new Set(delaCat.map(p => p.genero).filter(Boolean))];
  cont.innerHTML = `
    <button class="filtros-btn" type="button" id="filtrosBtn">
      <span class="fico">≡</span> Filtros <span class="fcount" id="fcount"></span>
    </button>
    <div class="filtros-panel" id="filtrosPanel" hidden>
      ${grupo("Tipo", "sub", subs, true)}
      ${grupo("Marca", "marca", marcas, false)}
      ${grupo("Género", "genero", generos, false)}
      <div class="acc" data-grp="orden">
        <button class="acc__h" type="button"><span>Orden</span><span class="arr">▾</span></button>
        <div class="acc__b">
          <span class="opt" data-f="orden" data-v="rel">Relevancia</span>
          <span class="opt" data-f="orden" data-v="precio-asc">Precio: menor a mayor</span>
          <span class="opt" data-f="orden" data-v="precio-desc">Precio: mayor a menor</span>
          <span class="opt" data-f="orden" data-v="nombre">Nombre A–Z</span>
        </div>
      </div>
    </div>`;
  panelListo = true;
  marcarSel();
}

function marcarSel() {
  document.querySelectorAll("#filtrosPanel .opt").forEach(o => {
    o.classList.toggle("sel", f[o.dataset.f] === o.dataset.v);
  });
  const activos = (f.sub !== "Todas") + (f.marca !== "Todas") + (f.genero !== "Todos") + (f.orden !== "rel");
  const c = $("#fcount"); if (c) { c.textContent = activos ? activos : ""; c.style.display = activos ? "" : "none"; }
}

function render() {
  const gridEl = $("#grid");
  if ((!CAT && !MODO_SEMI && !MODO_MARCA) || !gridEl) return;
  if (!panelListo && productos.length) buildPanel();
  if (MODO_MARCA && productos.length) tituloMarca();

  const lista = base()
    .filter(p =>
      (f.sub === "Todas" || p.subcategoria === f.sub) &&
      (f.marca === "Todas" || p.marca === f.marca) &&
      (f.genero === "Todos" || p.genero === f.genero));
  if (f.orden === "precio-asc") lista.sort((a, b) => precioDesde(a) - precioDesde(b));
  else if (f.orden === "precio-desc") lista.sort((a, b) => precioDesde(b) - precioDesde(a));
  else if (f.orden === "nombre") lista.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));

  if (!productos.length) { gridEl.innerHTML = `<p style="color:var(--muted)">Cargando…</p>`; return; }
  gridEl.innerHTML = lista.length ? lista.map(cardHTML).join("")
    : MODO_MARCA && !base().length
      ? `<p style="color:var(--muted)">Por ahora no tenemos productos de esta marca. <a href="index.html#marcas" style="color:var(--accent)">Ver otras marcas</a></p>`
      : `<p style="color:var(--muted)">Nada con esos filtros. Prueba quitar alguno.</p>`;
  marcarSel();
  observarReveal();
}

function tituloMarca() {
  const todos = base();
  const cuenta = {};
  todos.forEach(p => { cuenta[p.marca] = (cuenta[p.marca] || 0) + 1; });
  const nombre = Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a])[0] || _q.get("m") || "Marca";
  const bonito = nombre === nombre.toUpperCase() ? nombre.charAt(0) + nombre.slice(1).toLowerCase() : nombre;
  const t = $("#marcaTit"), s = $("#marcaSub");
  if (t) t.textContent = bonito;
  if (s) s.textContent = todos.length === 1 ? "1 producto" : `${todos.length} productos`;
  document.title = `${bonito} — Casa Norco`;
}

/* ---------- reveal ---------- */
function observarReveal() {
  io?.disconnect();
  io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: .12 });
  document.querySelectorAll(".reveal:not(.in)").forEach(el => io.observe(el));
}

/* ---------- interacción ---------- */
document.addEventListener("click", e => {
  // abrir/cerrar panel
  if (e.target.closest("#filtrosBtn")) { $("#filtrosPanel")?.toggleAttribute("hidden"); if (!$("#filtrosPanel")?.hidden) track("filtros_abrir", {}); return; }
  // abrir/cerrar sección del acordeón
  const h = e.target.closest(".acc__h");
  if (h) { h.parentElement.classList.toggle("open"); return; }
  // elegir opción de filtro
  const opt = e.target.closest("#filtrosPanel .opt");
  if (opt) {
    f[opt.dataset.f] = opt.dataset.v;
    const campoTxt = { sub: "tipo", marca: "marca", genero: "género" }[opt.dataset.f];
    if (campoTxt && !/^Tod[ao]s$/.test(opt.dataset.v)) track("filtro", { campo: opt.dataset.f, campoTxt, valor: opt.dataset.v });
    render();
    return;
  }
  // cerrar panel al hacer click fuera
  if (!e.target.closest("#filtros")) $("#filtrosPanel")?.setAttribute("hidden", "");
  // navegación / carrito
  if (e.target.closest("[data-add],[data-inc],[data-dec],[data-rm]")) return;
  const card = e.target.closest("[data-id]");
  if (card) window.location.href = `producto.html?id=${encodeURIComponent(card.dataset.id)}`;
});

initCart();
observarReveal();
document.addEventListener("cart:add", render);
