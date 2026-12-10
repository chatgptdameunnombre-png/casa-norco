export const firebaseConfig = {
  apiKey: "AIzaSyDeKk6Hr-3-nDDIVwh3fi5OIPUZJo5XKPY",
  authDomain: "bici-shop-demo.firebaseapp.com",
  projectId: "bici-shop-demo",
  storageBucket: "bici-shop-demo.firebasestorage.app",
  messagingSenderId: "1033432478399",
  appId: "1:1033432478399:web:6d6223f92caac268874c0a"
};

export const GOOGLE_CLIENT = "1033432478399-shpne90dc7bj3s2pvaisgs3h9fhd5bae.apps.googleusercontent.com";
export const GOOGLE_REGRESO = "cuenta.html";

export const DUENOS = ["admincasanorco@gmail.com"];
export const EDAD_MINIMA = 18;

export const WHATSAPP_NUMERO = "523343288620";

export const ENVIO_DOMICILIO = 380;

export const PAGO_TARJETA = false;

export const COBRO_WEBHOOK = "https://n8n.srv1473142.hstgr.cloud/webhook/casanorco-crear-pago";

export const ASESOR_WEBHOOK = "https://n8n.srv1473142.hstgr.cloud/webhook/casanorco-asesor";

export const PEDIDO_WEBHOOK = "https://n8n.srv1473142.hstgr.cloud/webhook/casanorco-pago-ok";
export const AVISO_WEBHOOK = "https://n8n.srv1473142.hstgr.cloud/webhook/casanorco-aviso";
export const CANCELAR_WEBHOOK = "https://n8n.srv1473142.hstgr.cloud/webhook/casanorco-cancelar";
export const BORRAR_CUENTA_WEBHOOK = "https://n8n.srv1473142.hstgr.cloud/webhook/casanorco-borrar-cuenta";

export const CITAS_TALLER_HORARIOS = "https://n8n.srv1473142.hstgr.cloud/webhook/casanorco-taller-horarios";
export const CITAS_TALLER_AGENDAR = "https://n8n.srv1473142.hstgr.cloud/webhook/casanorco-taller-agendar";
export const CITAS_MALETA_AGENDAR = "https://n8n.srv1473142.hstgr.cloud/webhook/casanorco-maleta-agendar";

export const NEGOCIO = {
  nombre: "Casa Norco",
  claim: "Bicicletas premium, taller y café",
  ciudad: "Zapopan, Jal.",
  direccion: "Av. Adolfo López Mateos Sur 3188, Agua Blanca Habitacional, 45235 Zapopan, Jal.",
  telefono: "33 4328 8620",
  horario: "Lun–Vie 9:00–19:00 · Sáb 9:00–14:00 · Dom cerrado",
  instagram: "https://www.instagram.com/casanorco",
  mapa: "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent("Casa Norco, Av. Adolfo López Mateos Sur 3188, Zapopan, Jal.")
};

export const usaFirebase = Object.values(firebaseConfig).every(v => v && v !== "PEGA_AQUI");
