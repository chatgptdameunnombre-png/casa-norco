import { firebaseConfig, usaFirebase } from "./config.js?v=42";
import { PRODUCTOS_SEED } from "./seed.js?v=42";

const LS_KEY = "bici_productos";
const LS_AUTH = "bici_auth";
const DEMO_USER = { email: "dueno@demo.com", pass: "demo1234" };

let impl;

if (usaFirebase) {
  impl = await crearImplFirebase();
} else {
  impl = crearImplDemo();
}

export function cambioDeStock(p, talla, paso) {
  if (!talla || !(p.tallaTipo === "tallas" && Array.isArray(p.tallas) && p.tallas.length))
    return { stock: Math.max(0, Number(p.stock || 0) + paso) };
  const tallas = p.tallas.map(t => t.talla === talla ? { ...t, stock: Math.max(0, Number(t.stock || 0) + paso) } : t);
  return { tallas, stock: tallas.reduce((a, t) => a + Number(t.stock || 0), 0) };
}

function separarFotos(data) {
  const { id, imagenes, ...resto } = data;
  const fotos = Array.isArray(imagenes) ? imagenes : [];
  const principal = { ...resto, imagen: fotos[0] || resto.imagen || "", nFotos: fotos.length };
  const extra = fotos.slice(1);
  return { id, principal, fotos, extra };
}

async function crearImplFirebase() {
  const { initializeApp } = await import("https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js");
  const {
    getFirestore, collection, onSnapshot, addDoc, doc, updateDoc, getDoc,
    deleteDoc, getDocs, setDoc, deleteField, query, orderBy, where, runTransaction
  } = await import("https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js");
  const {
    getAuth, initializeAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut,
    createUserWithEmailAndPassword, sendPasswordResetEmail, sendEmailVerification,
    GoogleAuthProvider, signInWithCredential, getAdditionalUserInfo,
    indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence, inMemoryPersistence
  } = await import("https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js");

  const app = initializeApp(firebaseConfig);
  const fdb = getFirestore(app);
  let auth;
  try {
    auth = initializeAuth(app, {
      persistence: [browserLocalPersistence, indexedDBLocalPersistence, browserSessionPersistence, inMemoryPersistence]
    });
  } catch (e) {
    auth = getAuth(app);
  }
  const quien = u => u ? { email: (u.email || "").toLowerCase(), uid: u.uid, nombre: u.displayName || "", google: (u.providerData || []).some(x => x.providerId === "google.com") } : null;
  const col = collection(fdb, "productos");
  const refProd = id => doc(fdb, "productos", id);
  const refFotos = id => doc(fdb, "productos_fotos", id);
  const refCliente = uid => doc(fdb, "clientes", uid);
  const refSolic = uid => doc(fdb, "solicitudes_mayoreo", uid);
  const colSolic = collection(fdb, "solicitudes_mayoreo");

  async function escribirFotos(id, extra) {
    if (extra.length) await setDoc(refFotos(id), { imagenes: extra });
    else await deleteDoc(refFotos(id)).catch(() => {});
  }

  return {
    modo: "nube",
    onProducts(cb) {
      return onSnapshot(query(col, orderBy("nombre")), snap => {
        cb(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      });
    },
    async addProduct(data) {
      const ref = data.id ? refProd(data.id) : doc(col);
      const { principal, extra } = separarFotos({ ...data, id: ref.id });
      await setDoc(ref, principal);
      await escribirFotos(ref.id, extra);
    },
    async updateProduct(id, patch) {
      if ("imagenes" in patch) {
        const { principal, extra } = separarFotos({ ...patch, id });
        await escribirFotos(id, extra);
        return updateDoc(refProd(id), { ...principal, imagenes: deleteField() });
      }
      return updateDoc(refProd(id), patch);
    },
    async deleteProduct(id) {
      await deleteDoc(refFotos(id)).catch(() => {});
      return deleteDoc(refProd(id));
    },
    async getFotos(id) {
      const fs = await getDoc(refFotos(id));
      const extra = fs.exists() ? (fs.data().imagenes || []) : null;
      const ms = await getDoc(refProd(id));
      const d = ms.exists() ? ms.data() : {};
      if (extra) return [d.imagen, ...extra].filter(Boolean);
      if (d.imagenes?.length) return d.imagenes;
      return d.imagen ? [d.imagen] : [];
    },
    login(email, pass) { return signInWithEmailAndPassword(auth, String(email).trim().toLowerCase(), String(pass).trim()); },
    registrar(email, pass) { return createUserWithEmailAndPassword(auth, String(email).trim().toLowerCase(), String(pass).trim()); },
    async entrarConGoogle(idToken) {
      const cred = await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
      return { ...quien(cred.user), nuevo: !!getAdditionalUserInfo(cred)?.isNewUser };
    },
    usuarioAhora() { return quien(auth.currentUser); },
    async token() { return auth.currentUser ? auth.currentUser.getIdToken() : null; },
    async borrarMiAcceso() { if (auth.currentUser) await auth.currentUser.delete(); },
    resetPass(email) { return sendPasswordResetEmail(auth, email); },
    async mandarVerificacion() { const u = auth.currentUser; if (u && !u.emailVerified && u.email) await sendEmailVerification(u); },
    logout() { return signOut(auth); },
    onAuth(cb) { return onAuthStateChanged(auth, u => cb(quien(u))); },
    async guardarPerfil(uid, data) { await setDoc(refCliente(uid), data, { merge: true }); },
    async getPerfil(uid) { const s = await getDoc(refCliente(uid)); return s.exists() ? s.data() : null; },
    async solicitarMayoreo(uid, data) { await setDoc(refSolic(uid), { ...data, estado: "pendiente", creado: new Date().toISOString() }, { merge: true }); },
    async getMiMayoreo(uid) { try { const s = await getDoc(refSolic(uid)); return s.exists() ? s.data() : null; } catch { return null; } },
    async listarMayoreo() { const snap = await getDocs(colSolic); return snap.docs.map(d => ({ uid: d.id, ...d.data() })); },
    async resolverMayoreo(uid, aprobado) { await updateDoc(refSolic(uid), { estado: aprobado ? "aprobado" : "rechazado", resuelto: new Date().toISOString() }); },
    async misCompras(uid) {
      if (!uid) return [];
      const snap = await getDocs(query(collection(fdb, "ventas"), where("clienteUid", "==", uid)));
      return snap.docs.map(d => ({ ...d.data(), id: d.id }))
        .sort((a, b) => String(b.fechaISO || "").localeCompare(String(a.fechaISO || "")));
    },
    async borrarPerfil(uid) { await deleteDoc(refCliente(uid)); },
    async listarVentas() { const snap = await getDocs(collection(fdb, "ventas")); return snap.docs.map(d => ({ ...d.data(), id: d.id })); },
    async productosParaFoto() { const snap = await getDocs(collection(fdb, "productos")); return snap.docs.map(d => ({ id: d.id, imagen: String(d.data().imagen || "").startsWith("data:") ? "" : (d.data().imagen || "") })); },
    async borrarSesion(id) { await deleteDoc(doc(fdb, "sesiones", id)); },
    async listarClientes() { const snap = await getDocs(collection(fdb, "clientes")); return snap.docs.map(d => ({ ...d.data(), uid: d.id })); },
    onVentas(cb, onErr) {
      return onSnapshot(collection(fdb, "ventas"), snap => {
        cb(snap.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => String(b.fechaISO || "").localeCompare(String(a.fechaISO || ""))));
      }, onErr);
    },
    async marcarVentaPagada(id) {
      const ref = doc(fdb, "ventas", id);
      await runTransaction(fdb, async tx => {
        const s = await tx.get(ref);
        const estado = s.exists() ? s.data().estado : "borrada";
        if (estado !== "por_cobrar") throw new Error("CAMBIO:" + estado);
        tx.update(ref, { estado: "pagada", confirmada: new Date().toISOString() });
      });
    },
    async marcarVentaEntregada(id) {
      const ref = doc(fdb, "ventas", id);
      await runTransaction(fdb, async tx => {
        const s = await tx.get(ref);
        const estado = s.exists() ? s.data().estado : "borrada";
        if (estado !== "pagada") throw new Error("CAMBIO:" + estado);
        tx.update(ref, { estado: "entregada", entregada: new Date().toISOString() });
      });
    },
    async regresarVenta(id) {
      const ref = doc(fdb, "ventas", id);
      await runTransaction(fdb, async tx => {
        const s = await tx.get(ref);
        const estado = s.exists() ? s.data().estado : "borrada";
        if (estado !== "entregada") throw new Error("CAMBIO:" + estado);
        tx.update(ref, { estado: "pagada", entregada: deleteField() });
      });
    },
    async cancelarVenta(id, motivo) {
      const ref = doc(fdb, "ventas", id);
      return runTransaction(fdb, async tx => {
        const s = await tx.get(ref);
        if (!s.exists()) throw new Error("CAMBIO:borrada");
        const v = s.data();
        if (!["por_cobrar", "pagada"].includes(v.estado)) throw new Error("CAMBIO:" + v.estado);
        let lineas = [];
        try { lineas = JSON.parse(v.lineas || "[]"); } catch { }
        const porId = {};
        for (const l of lineas) if (l && l.id && Number(l.qty) > 0) (porId[l.id] = porId[l.id] || []).push(l);
        const prods = {};
        for (const pid of Object.keys(porId)) {
          const ps = await tx.get(refProd(pid));
          if (ps.exists()) prods[pid] = ps.data();
        }
        let devueltos = 0;
        const faltan = [];
        for (const [pid, ls] of Object.entries(porId)) {
          const p = prods[pid];
          if (!p) { ls.forEach(l => faltan.push((l.nombre || pid) + (l.talla ? " talla " + l.talla : "") + " x" + l.qty)); continue; }
          let cambio = { stock: Number(p.stock || 0) };
          for (const l of ls) {
            cambio = cambioDeStock({ ...p, ...cambio }, l.talla || "", Number(l.qty));
            devueltos += Number(l.qty);
          }
          tx.update(refProd(pid), cambio);
        }
        tx.update(ref, { estado: "cancelada", cancelada: new Date().toISOString(), motivo: motivo || "La canceló el dueño", ...(faltan.length ? { stockPendiente: faltan.join(", ") } : {}) });
        return { devueltos, faltan };
      });
    },
    async ajustarStock(id, talla, paso) {
      return runTransaction(fdb, async tx => {
        const s = await tx.get(refProd(id));
        if (!s.exists()) throw new Error("no existe");
        const cambio = cambioDeStock(s.data(), talla, paso);
        tx.update(refProd(id), cambio);
        return cambio;
      });
    },
    async seedIfEmpty() {
      const snap = await getDocs(col);
      if (snap.empty) {
        for (const p of PRODUCTOS_SEED) {
          const { principal, extra } = separarFotos(p);
          await setDoc(refProd(p.id), principal);
          await escribirFotos(p.id, extra);
        }
      }
    },
    async optimizarCatalogo(onProgress) {
      const snap = await getDocs(col);
      let hechos = 0;
      for (const d of snap.docs) {
        const data = d.data();
        if (!data.imagenes?.length) continue;
        const extra = data.imagenes.slice(1);
        await escribirFotos(d.id, extra);
        await updateDoc(refProd(d.id), {
          imagen: data.imagenes[0] || data.imagen || "",
          nFotos: data.imagenes.length,
          imagenes: deleteField()
        });
        hechos++;
        onProgress?.(hechos);
      }
      return hechos;
    }
  };
}

function crearImplDemo() {
  const bc = "BroadcastChannel" in window ? new BroadcastChannel("bici-shop") : null;
  const listeners = new Set();
  const authListeners = new Set();

  const leer = () => {
    try { return JSON.parse(localStorage.getItem(LS_KEY)) || []; }
    catch { return []; }
  };
  const guardar = (arr) => {
    localStorage.setItem(LS_KEY, JSON.stringify(arr));
    notificar();
    bc?.postMessage("cambio");
  };
  const ligero = ({ imagenes, ...p }) => ({ ...p, imagen: (imagenes?.[0]) || p.imagen || "", nFotos: imagenes?.length || (p.imagen ? 1 : 0) });
  const notificar = () => {
    const arr = [...leer()].map(ligero).sort((a, b) => a.nombre.localeCompare(b.nombre));
    listeners.forEach(cb => cb(arr));
  };

  bc?.addEventListener("message", notificar);
  window.addEventListener("storage", e => { if (e.key === LS_KEY) notificar(); });

  const usuarioActual = () => {
    try { return JSON.parse(localStorage.getItem(LS_AUTH)); } catch { return null; }
  };
  const notificarAuth = () => authListeners.forEach(cb => cb(usuarioActual()));

  return {
    modo: "demo",
    onProducts(cb) {
      listeners.add(cb);
      cb([...leer()].map(ligero).sort((a, b) => a.nombre.localeCompare(b.nombre)));
      return () => listeners.delete(cb);
    },
    async addProduct(data) {
      const arr = leer();
      const id = data.id || `p_${Date.now()}`;
      const fotos = Array.isArray(data.imagenes) ? data.imagenes : (data.imagen ? [data.imagen] : []);
      const i = arr.findIndex(p => p.id === id);
      const item = { ...data, id, imagenes: fotos, imagen: fotos[0] || "" };
      if (i >= 0) arr[i] = item; else arr.push(item);
      guardar(arr);
    },
    async updateProduct(id, patch) {
      const arr = leer();
      const i = arr.findIndex(p => p.id === id);
      if (i < 0) return;
      const merged = { ...arr[i], ...patch };
      if ("imagenes" in patch) {
        const fotos = Array.isArray(patch.imagenes) ? patch.imagenes : [];
        merged.imagenes = fotos;
        merged.imagen = fotos[0] || "";
      }
      arr[i] = merged;
      guardar(arr);
    },
    async deleteProduct(id) {
      guardar(leer().filter(p => p.id !== id));
    },
    async getFotos(id) {
      const p = leer().find(x => x.id === id);
      if (!p) return [];
      return p.imagenes?.length ? p.imagenes : (p.imagen ? [p.imagen] : []);
    },
    async login(email, pass) {
      if (email.trim().toLowerCase() === DEMO_USER.email && pass === DEMO_USER.pass) {
        localStorage.setItem(LS_AUTH, JSON.stringify({ email: DEMO_USER.email, uid: "demo_owner" }));
        notificarAuth();
        return true;
      }
      const err = new Error("Correo o contraseña incorrectos");
      err.code = "auth/invalid-credential";
      throw err;
    },
    async registrar(email, pass) {
      const e = email.trim().toLowerCase();
      localStorage.setItem(LS_AUTH, JSON.stringify({ email: e, uid: "demo_" + e }));
      notificarAuth();
      return true;
    },
    async resetPass() { return true; },
    async guardarPerfil(uid, data) { localStorage.setItem("bici_perfil_" + uid, JSON.stringify(data)); },
    async getPerfil(uid) { try { return JSON.parse(localStorage.getItem("bici_perfil_" + uid)); } catch { return null; } },
    async solicitarMayoreo(uid, data) { localStorage.setItem("bici_mayoreo_" + uid, JSON.stringify({ ...data, estado: "pendiente" })); },
    async getMiMayoreo(uid) { try { return JSON.parse(localStorage.getItem("bici_mayoreo_" + uid)); } catch { return null; } },
    async listarMayoreo() { return []; },
    async resolverMayoreo() {},
    async logout() { localStorage.removeItem(LS_AUTH); notificarAuth(); },
    onAuth(cb) { authListeners.add(cb); cb(usuarioActual()); return () => authListeners.delete(cb); },
    usuarioAhora() { return usuarioActual(); },
    async token() { return null; },
    async entrarConGoogle() { throw Object.assign(new Error("demo"), { code: "auth/operation-not-allowed" }); },
    async borrarMiAcceso() { localStorage.removeItem(LS_AUTH); notificarAuth(); },
    async misCompras() { return []; },
    async borrarPerfil(uid) { localStorage.removeItem("bici_perfil_" + uid); },
    async listarClientes() { return []; },
    async listarVentas() { return []; },
    async productosParaFoto() { return []; },
    async borrarSesion() {},
    onVentas(cb) { cb([]); return () => {}; },
    async marcarVentaPagada() {},
    async marcarVentaEntregada() {},
    async regresarVenta() {},
    async cancelarVenta() { return { devueltos: 0, faltan: [] }; },
    async ajustarStock() { return {}; },
    async seedIfEmpty() {
      if (leer().length === 0) guardar(PRODUCTOS_SEED.map(p => ({ ...p })));
    },
    async optimizarCatalogo() { return 0; }
  };
}

export const db = impl;
export const MODO = impl.modo;
export const CREDS_DEMO = DEMO_USER;
