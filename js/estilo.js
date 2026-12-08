(() => {
  const root = document.documentElement;
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const hero = document.querySelector(".vh");
  if (hero) requestAnimationFrame(() => requestAnimationFrame(() => hero.classList.add("vh--on")));

  let n = 0;
  document.querySelectorAll("body > section .sec-head").forEach(h => {
    if (h.closest(".vh") || h.querySelector(".vb-num")) return;
    n++;
    const num = document.createElement("span");
    num.className = "vb-num";
    num.setAttribute("aria-hidden", "true");
    num.textContent = String(n).padStart(2, "0");
    h.prepend(num);
  });

  const ahora = document.getElementById("citasAhora");
  if (ahora) {
    const mx = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Mexico_City" }));
    const d = mx.getDay(), h = mx.getHours() + mx.getMinutes() / 60;
    const H = { 1: [9, 19], 2: [9, 19], 3: [9, 19], 4: [9, 19], 5: [9, 19], 6: [9, 14] }[d];
    const abierto = !!H && h >= H[0] && h < H[1];
    ahora.textContent = abierto ? "Abierto ahora" : "Cerrado ahora";
    ahora.classList.toggle("on", abierto);
    document.querySelectorAll(".citas-horario li").forEach(li => li.classList.toggle("hoy", li.dataset.d.split(",").includes(String(d))));
  }

  const mc = document.querySelector(".marcas-car[data-fuente]");
  if (mc) {
    const nrm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
    fetch(mc.dataset.fuente).then(r => r.ok ? r.json() : null).then(d => {
      if (!d) return;
      const marcas = (d.documents || []).map(x => nrm(x.fields?.marca?.stringValue));
      mc.querySelectorAll(".marca-c[data-m]").forEach(t => {
        const k = nrm(t.dataset.m), c = marcas.filter(m => m.startsWith(k)).length;
        const n = t.querySelector(".marca-c__n");
        if (n && c) n.textContent = c === 1 ? "1 producto" : c + " productos";
      });
    }).catch(() => {});
    const pista = mc.querySelector(".marcas-car__pista");
    const bts = [...mc.querySelectorAll(".marcas-car__btn")];
    const estado = () => {
      const ult = pista.lastElementChild;
      bts[0].disabled = pista.scrollLeft <= 4;
      bts[1].disabled = !ult || ult.getBoundingClientRect().right <= mc.getBoundingClientRect().right + 4;
    };
    bts.forEach(b => b.addEventListener("click", () => {
      const c = pista.querySelector(".marca-c");
      const ancho = c ? c.offsetWidth + 16 : 300;
      const paso = ancho * Math.max(1, Math.floor(pista.clientWidth / ancho));
      pista.scrollBy({ left: paso * Number(b.dataset.dir), behavior: quieto ? "auto" : "smooth" });
    }));
    pista.addEventListener("scroll", () => requestAnimationFrame(estado), { passive: true });
    addEventListener("resize", estado, { passive: true });
    estado();
  }

  const hdr = document.querySelector(".hdr");
  const par = [...document.querySelectorAll("[data-par]")];
  let pend = false;
  const alScroll = () => {
    pend = false;
    const y = scrollY;
    hdr?.classList.toggle("hdr--flota", y > 24);
    if (!quieto && y < innerHeight * 1.5) par.forEach(el => { el.style.transform = `translate3d(${y * parseFloat(el.dataset.par)}px,0,0)`; });
    const alto = document.documentElement.scrollHeight - innerHeight;
    root.style.setProperty("--vy", alto > 0 ? Math.min(y / alto, 1).toFixed(3) : "0");
  };
  const espera = new Set();
  const revisar = () => {
    const lim = innerHeight * .94;
    espera.forEach(el => {
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) return;
      if (r.top < lim && r.bottom > 0) { el.classList.add("v-in"); espera.delete(el); }
    });
  };
  const SEL = ".card:not(.v-obs), .rev-card:not(.v-obs), .marca-c:not(.v-obs), .collage > *:not(.v-obs), .info-block:not(.v-obs), .rel-card:not(.v-obs)";
  const marcar = () => {
    document.querySelectorAll(SEL).forEach((el, i) => {
      el.classList.add("v-obs");
      el.style.setProperty("--vd", (i % 6) * 70 + "ms");
      espera.add(el);
    });
    requestAnimationFrame(revisar);
  };
  const alMover = () => { if (!pend) { pend = true; requestAnimationFrame(() => { alScroll(); revisar(); }); } };
  addEventListener("scroll", alMover, { passive: true });
  addEventListener("resize", alMover, { passive: true });
  alScroll();
  marcar();
  let tm = 0;
  new MutationObserver(() => { clearTimeout(tm); tm = setTimeout(marcar, 60); }).observe(document.body, { childList: true, subtree: true });

  if (!quieto && matchMedia("(hover:hover)").matches) {
    document.addEventListener("pointermove", e => {
      const c = e.target.closest?.(".card, .cuadro, .rev-card");
      if (!c) return;
      const r = c.getBoundingClientRect();
      c.style.setProperty("--mx", ((e.clientX - r.left) / r.width * 100).toFixed(1) + "%");
      c.style.setProperty("--my", ((e.clientY - r.top) / r.height * 100).toFixed(1) + "%");
    }, { passive: true });
  }
})();
