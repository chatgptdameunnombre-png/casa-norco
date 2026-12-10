import { catalogoRapido, fotosRapido, escH } from "./catalogo.js?v=42";
import { track, trackProducto } from "./track.js?v=42";
import { setProductos, initCart, enCarrito, addCart } from "./cart.js?v=42";
import { ENVIO_DOMICILIO, PAGO_TARJETA } from "./config.js?v=42";
import { iniciarPago, iniciarTransferencia } from "./checkout.js?v=42";
import { tieneTallas, tallasDe, stockDeTalla, stockTotal, precioTalla, precioDesde, preciosVarian, etiquetaStock } from "./tallas.js?v=42";
import { onMayoreo, precioHTML, precioMay } from "./mayoreo.js?v=42";

const $ = s => document.querySelector(s);
const money = n => "$" + Number(n).toLocaleString("es-MX");
const id = new URLSearchParams(location.search).get("id");

let productos = [];
let fotosCache = null;
let entregaProd = null;
let vistoId = null;
let tallaSel = null;
let metodoPagoProd = PAGO_TARJETA ? "tarjeta" : "transferencia";

const fotosExtra = id ? fotosRapido(id) : Promise.resolve([]);
function recibir(list) {
  productos = list;
  setProductos(list);
  render();
  const p = list.find(x => x.id === id);
  if (p && fotosCache === null) fotosExtra.then(extra => {
    if (!extra || !extra.length) return;
    fotosCache = [p.imagen, ...extra].filter(Boolean);
    render();
  });
}
queueMicrotask(() => catalogoRapido(recibir));
onMayoreo(() => render());

function tallaBtn(t, on) {
  const ag = Number(t.stock) <= 0;
  const color = ag ? "#7a7a82" : (on ? "#c6f032" : "#f4f4f5");
  const borde = on ? "#c6f032" : "#2a2a30";
  const fondo = on ? "rgba(198,240,50,.12)" : "#17171b";
  return `<button type="button" class="talla-btn" data-talla="${t.talla}" style="min-width:48px;padding:9px 13px;border-radius:11px;border:1px solid ${borde};background:${fondo};color:${color};cursor:pointer;font-weight:800;${ag ? "text-decoration:line-through" : ""}">${t.talla}</button>`;
}

function render() {
  const cont = $("#producto");
  if (!cont) return;
  const p = productos.find(x => x.id === id);
  if (!productos.length) { cont.innerHTML = `<p style="color:var(--muted)">Cargando…</p>`; return; }
  if (!p) {
    cont.innerHTML = `<div class="prod-404"><h2>Producto no encontrado</h2><a href="index.html" class="btn">← Volver a la tienda</a></div>`;
    return;
  }
  if (vistoId !== p.id) { vistoId = p.id; trackProducto(p); track("ver_producto", { id: p.id, nombre: p.nombre, marca: p.marca || "", categoria: p.categoria || "" }); }
  const sized = tieneTallas(p);
  const stockActual = sized ? (tallaSel ? stockDeTalla(p, tallaSel) : stockTotal(p)) : stockTotal(p);
  const precioActual = sized ? (tallaSel ? precioTalla(p, tallaSel) : precioDesde(p)) : Number(p.precio || 0);
  const st = etiquetaStock(stockActual);
  const puede = sized ? (!!tallaSel && stockDeTalla(p, tallaSel) > 0) : stockActual > 0;
  const precioLinea = (sized && !tallaSel && preciosVarian(p)) ? "desde " + precioHTML(precioDesde(p)) : precioHTML(precioActual);
  const labelAdd = (sized && !tallaSel) ? "Elige tu talla" : (puede ? (enCarrito(p.id, sized ? tallaSel : null) >= stockActual ? "Máximo" : "Agregar al carrito") : "Agotado");
  const labelBuy = (sized && !tallaSel) ? "Elige tu talla" : (puede ? "Comprar" : "Agotado");
  const topeAdd = puede && enCarrito(p.id, sized ? tallaSel : null) >= stockActual;

  const fotos = fotosCache?.length ? fotosCache : (p.imagenes?.length ? p.imagenes : (p.imagen ? [p.imagen] : []));
  const volver = p.categoria === "Bicicletas" ? "bicicletas.html" : "accesorios.html";

  const galeria = fotos.length
    ? `<div class="prod__main"><img id="prodMainImg" src="${escH(fotos[0])}" alt="${escH(p.nombre)}" fetchpriority="high"></div>
       ${fotos.length > 1 ? `<div class="prod__thumbs">${fotos.map((f, i) =>
         `<button class="prod__thumb ${i === 0 ? "on" : ""}" data-thumb="${escH(f)}"><img src="${escH(f)}" alt="" loading="lazy"></button>`).join("")}</div>` : ""}`
    : `<div class="prod__main prod__main--ph">📷 Sin foto todavía</div>`;

  const specs = (p.specs || []).length
    ? `<h4 class="prod__spectitle">Especificaciones</h4><ul class="prod__specs">${p.specs.map(s => `<li>${escH(s)}</li>`).join("")}</ul>`
    : "";

  const tallasBloque = sized
    ? `<div style="margin:12px 0 4px;font-size:13px;color:#c9c9cf;font-weight:600">Talla${tallaSel ? ": " + tallaSel : ""}</div>
       <div style="display:flex;gap:8px;flex-wrap:wrap">${tallasDe(p).map(t => tallaBtn(t, t.talla === tallaSel)).join("")}</div>`
    : `<div style="margin:8px 0 2px;font-size:12.5px;color:#9a9aa2">Talla universal</div>`;

  cont.innerHTML = `
    <a href="${volver}" class="volver">← ${escH(p.categoria)}</a>
    <div class="prod">
      <div class="prod__galeria">${galeria}</div>
      <div class="prod__info">
        <span class="prod__brand">${escH(p.marca)}${p.subcategoria ? " · " + escH(p.subcategoria) : ""}</span>
        <h1 class="prod__name">${escH(p.nombre)}</h1>
        <div class="prod__price">${precioLinea} <span>MXN</span></div>
        <span class="stock stock--${st.cls}">${st.txt}</span>
        <p class="prod__envio">Envío a domicilio por ${money(ENVIO_DOMICILIO)} o recógelo sin costo en la tienda.</p>
        ${tallasBloque}
        <div class="pd-botones">
          <button class="add-btn add-btn--big pd-carrito" id="addBtn2" ${puede && !topeAdd ? "" : "disabled"}>${labelAdd}</button>
          <button class="add-btn add-btn--big pd-pagar" id="buyNow" ${puede ? "" : "disabled"}>${labelBuy}</button>
        </div>
        <div id="prodTotal" class="pd-aviso"></div>
        ${p.descripcion ? `<p class="prod__desc">${escH(p.descripcion)}</p>` : ""}
        ${specs}
      </div>
    </div>`;
  document.title = `${p.nombre} — Casa Norco`;
  relacionados();
}

function cardRel(x) {
  const precio = preciosVarian(x) ? `desde ${money(precioDesde(x))}` : money(precioDesde(x));
  const media = x.imagen
    ? `<img src="${escH(x.imagen)}" alt="${escH(x.nombre)}" loading="lazy" decoding="async" onerror="this.style.display='none'">`
    : `<span class="card__ph">📷</span>`;
  const flag = x.seminuevo ? `<span class="rel-card__flag">Usado</span>` : "";
  return `<a class="rel-card" href="producto.html?id=${encodeURIComponent(x.id)}">
      <div class="rel-card__media">${media}${flag}</div>
      <div class="rel-card__body">
        <div class="rel-card__name">${escH(x.nombre)}</div>
        <div class="rel-card__price">${precio}</div>
      </div>
    </a>`;
}

function relacionados() {
  const cont = $("#relacionados");
  const p = productos.find(x => x.id === id);
  if (!cont || !p) return;
  const esUsado = !!p.seminuevo;
  let rel = productos.filter(x =>
    x.id !== p.id &&
    !x.oculto &&
    x.categoria === p.categoria &&
    !!x.seminuevo === esUsado &&
    stockTotal(x) > 0
  );
  rel.sort((a, b) => (b.subcategoria === p.subcategoria ? 1 : 0) - (a.subcategoria === p.subcategoria ? 1 : 0));
  rel = rel.slice(0, 12);
  if (!rel.length) { cont.innerHTML = ""; return; }
  cont.innerHTML = `
    <div class="wrap">
      <div class="sec-head" style="margin-bottom:18px">
        <span class="eyebrow">También te puede gustar</span>
        <h2 style="font-size:24px">Productos relacionados</h2>
      </div>
    </div>
    <div class="rel-row">${rel.map(cardRel).join("")}</div>`;
}

function pintarEntrega() {
  document.querySelectorAll(".entrega-op").forEach(b => b.classList.toggle("on", b.dataset.entrega === entregaProd));
  const mapa = $("#pagoMapa");
  if (mapa) mapa.hidden = entregaProd !== "tienda";
  actualizarTotal();
}

function pintarPago() {
  document.querySelectorAll(".pago-op").forEach(b => b.classList.toggle("on", b.dataset.pago === metodoPagoProd));
  actualizarTotal();
}

function cerrarPago() {
  $("#pagoModal")?.remove();
  document.removeEventListener("keydown", teclaPago);
}
function teclaPago(e) { if (e.key === "Escape") cerrarPago(); }

function abrirPago() {
  const p = productos.find(x => x.id === id);
  if (!p) return;
  const sized = tieneTallas(p);
  if (sized && !tallaSel) { err("Elige tu talla"); return; }
  cerrarPago();
  const m = document.createElement("div");
  m.className = "cn-modal";
  m.id = "pagoModal";
  m.innerHTML = `
    <div class="cn-modal__caja" role="dialog" aria-modal="true" aria-labelledby="pagoT">
      <button type="button" class="cn-modal__x" aria-label="Cerrar">×</button>
      <h2 class="cn-modal__t" id="pagoT">Pagar</h2>
      <p class="cn-modal__p">${escH(p.nombre)}${sized ? " · Talla " + escH(tallaSel) : ""}</p>
      <div class="pago-modal__paso">1 · ¿Dónde lo quieres recibir?</div>
      <div class="pago-modal__ops">
        <button type="button" class="entrega-op" data-entrega="tienda">Recoger en tienda<small>Sin costo</small></button>
        <button type="button" class="entrega-op" data-entrega="domicilio">A domicilio<small>+${money(ENVIO_DOMICILIO)}</small></button>
      </div>
      <a class="mapa-tienda" id="pagoMapa" href="https://maps.app.goo.gl/UQ9PwpCc3v8Hzky57" target="_blank" rel="noopener" hidden>Cómo llegar a la tienda →</a>
      <div class="pago-modal__paso">2 · ¿Cómo quieres pagar?</div>
      <div class="pago-modal__ops">
        ${PAGO_TARJETA ? `<button type="button" class="pago-op" data-pago="tarjeta">Tarjeta<small>Mercado Pago</small></button>` : ""}
        <button type="button" class="pago-op" data-pago="transferencia">Transferencia<small>Bancaria</small></button>
      </div>
      <div class="pago-modal__total">Total <b id="pagoTotal"></b></div>
      <p class="pago-modal__err" id="pagoErr"></p>
      <button type="button" class="add-btn add-btn--big pd-pagar" id="pagoSeguir">Continuar al pago</button>
      <p class="pago-modal__legal"><a href="legales.html#privacidad" target="_blank" rel="noopener">Aviso de privacidad</a></p>
    </div>`;
  m.addEventListener("click", e => { if (e.target === m || e.target.closest(".cn-modal__x")) cerrarPago(); });
  document.addEventListener("keydown", teclaPago);
  document.body.appendChild(m);
  pintarEntrega();
  pintarPago();
  track("abrir_pago", { id: p.id });
}

function precioSel(p) {
  const sized = tieneTallas(p);
  return sized ? (tallaSel ? precioTalla(p, tallaSel) : precioDesde(p)) : Number(p.precio || 0);
}

function actualizarTotal() {
  const p = productos.find(x => x.id === id);
  const el = $("#pagoTotal");
  if (!p || !el) return;
  const base = precioSel(p);
  const prod = metodoPagoProd === "transferencia" ? precioMay(base) : base;
  el.textContent = money(prod + (entregaProd === "domicilio" ? ENVIO_DOMICILIO : 0));
  const e = $("#pagoErr"); if (e) e.textContent = "";
}

function err(txt) {
  const el = $("#pagoModal") ? $("#pagoErr") : $("#prodTotal");
  if (el) { el.style.color = "#ff6b6b"; el.textContent = txt; }
}

function agregar() {
  const p = productos.find(x => x.id === id);
  if (!p) return;
  const sized = tieneTallas(p);
  if (sized && !tallaSel) { err("Elige tu talla"); return; }
  addCart(p.id, sized ? tallaSel : null);
}

function comprarDirecto() {
  const p = productos.find(x => x.id === id);
  if (!p) return;
  const sized = tieneTallas(p);
  if (sized && !tallaSel) { err("Elige tu talla"); return; }
  const stock = sized ? stockDeTalla(p, tallaSel) : stockTotal(p);
  if (stock <= 0) return;
  if (!entregaProd) { err("Elige dónde lo quieres recibir"); return; }
  track("comprar_directo", { id, metodo: metodoPagoProd });
  cerrarPago();
  const precio = precioSel(p);
  const prodInfo = [{ id: p.id, qty: 1, title: p.nombre, talla: sized ? tallaSel : "" }];
  if (metodoPagoProd === "transferencia" || !PAGO_TARJETA) {
    const total = precio + (entregaProd === "domicilio" ? ENVIO_DOMICILIO : 0);
    iniciarTransferencia({ productos: prodInfo, entrega: entregaProd, total, onError: () => err("No se pudo, intenta de nuevo") });
    return;
  }
  const title = sized ? `${p.nombre} — Talla ${tallaSel}` : p.nombre;
  const items = [{ title, quantity: 1, unit_price: precio, currency_id: "MXN" }];
  if (entregaProd === "domicilio") items.push({ title: "Envío a domicilio", quantity: 1, unit_price: ENVIO_DOMICILIO, currency_id: "MXN" });
  iniciarPago({
    items,
    productos: prodInfo,
    entrega: entregaProd,
    onError: () => err("No se pudo generar el pago, intenta de nuevo")
  });
}

document.addEventListener("click", e => {
  const th = e.target.closest("[data-thumb]");
  if (th) {
    $("#prodMainImg").src = th.dataset.thumb;
    document.querySelectorAll(".prod__thumb").forEach(t => t.classList.toggle("on", t === th));
    return;
  }
  const tb = e.target.closest(".talla-btn");
  if (tb) { const antes = tallaSel; tallaSel = tb.dataset.talla; track(antes ? "cambia_talla" : "elige_talla", { talla: tallaSel, antes: antes || "", id }); render(); return; }
  const eb = e.target.closest("[data-entrega]");
  if (eb) { entregaProd = eb.dataset.entrega; track("elige_entrega", { entrega: entregaProd, donde: "producto" }); pintarEntrega(); return; }
  const pb = e.target.closest("[data-pago]");
  if (pb) { metodoPagoProd = pb.dataset.pago; track("elige_pago", { metodo: metodoPagoProd, donde: "producto" }); pintarPago(); return; }
  if (e.target.closest("#addBtn2")) { agregar(); return; }
  if (e.target.closest("#buyNow")) { abrirPago(); return; }
  if (e.target.closest("#pagoSeguir")) comprarDirecto();
});
document.addEventListener("cart:add", render);

initCart();
