// Función "huella" (Supabase Edge Function): registro del celular y confirmación de entregas
// con huella/rostro (WebAuthn / passkeys). Es la ÚNICA que puede leer y escribir la tabla
// privada huella_privado (llaves públicas, retos y confirmaciones verificadas).
// Al crearla en Supabase: desactivar "Verify JWT" (la página del celular no tiene sesión).
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from 'npm:@simplewebauthn/server@13';

const RP_ID = 'alfonsomt125.github.io';
const ORIGIN = 'https://alfonsomt125.github.io';
const RP_NAME = 'Servicios Generales CAB';
const VENCE_REGISTRO = 24 * 3600 * 1000, VENCE_RETO = 10 * 60 * 1000;
const PRIV = 'huella_privado', PUB = 'app_storage';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
// Llave de servicio: la nueva (sb_secret_…) si existe; si no, la antigua service_role.
function llaveServicio() {
  try { const k = Object.values(JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'))[0]; if (k) return k; } catch (_) { /* sigue */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
}
const db = createClient(Deno.env.get('SUPABASE_URL'), llaveServicio());

async function leer(k) {
  const { data, error } = await db.from(PRIV).select('value').eq('key', k).maybeSingle();
  if (error) throw error;
  return data ? data.value : null;
}
async function guardar(k, v) {
  const { error } = await db.from(PRIV).upsert({ key: k, value: v, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) throw error;
}
async function borrar(k) { await db.from(PRIV).delete().eq('key', k); }
function tokenNuevo() {
  const a = new Uint8Array(18); crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/[+/=]/g, '').slice(0, 24);
}
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const limpio = (s) => String(s || '').replace(/[^A-Za-z0-9]/g, '');
class Fallo extends Error { constructor(m, s = 400) { super(m); this.status = s; } }

async function leerPublica(k) {
  const { data, error } = await db.from(PUB).select('value').eq('key', k).maybeSingle();
  if (error) throw error;
  return data ? JSON.parse(data.value) : null;
}
const confirmaPublica = (t) => leerPublica('confirma_' + t);
async function opcionesHuella(trabajadorId) {
  const pk = trabajadorId && await leer('pk_' + trabajadorId);
  if (!pk || !pk.creds.length) return null;
  return generateAuthenticationOptions({ rpID: RP_ID, userVerification: 'required', allowCredentials: pk.creds.map((c) => ({ id: c.id, transports: c.transports })) });
}
// Verifica la huella contra el reto guardado y actualiza el contador de la llave
async function verificarHuella(ch, resp) {
  const pk = await leer('pk_' + ch.trabajadorId), cred = pk && pk.creds.find((c) => c.id === (resp && resp.id));
  if (!cred) throw new Fallo('Este celular no está registrado para esta persona.', 403);
  const v = await verifyAuthenticationResponse({
    response: resp, expectedChallenge: ch.reto, expectedOrigin: ORIGIN, expectedRPID: RP_ID, requireUserVerification: true,
    credential: { id: cred.id, publicKey: deB64(cred.publicKey), counter: cred.counter, transports: cred.transports },
  });
  if (!v.verified) throw new Fallo('No se pudo verificar la huella.', 403);
  cred.counter = v.authenticationInfo.newCounter; await guardar('pk_' + ch.trabajadorId, pk);
}

async function exigirSesion(req, msg) {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data } = await db.auth.getUser(jwt);
  if (!data || !data.user) throw new Fallo(msg || 'Inicia sesión en la app.', 401);
  return data.user;
}
// Rostro: huella numérica de 128 valores (face-api). Se compara por distancia euclidiana.
// 0,55: algo más tolerante que 0,5 a cambios de luz y cámara de la tableta (la verificación se hace en persona).
const UMBRAL_ROSTRO = 0.55;
function descriptorValido(d) { return Array.isArray(d) && d.length === 128 && d.every((x) => typeof x === 'number' && isFinite(x)); }
function distancia(a, b) { let t = 0; for (let i = 0; i < 128; i++) { const d = a[i] - b[i]; t += d * d; } return Math.sqrt(t); }

const acciones = {
  // Desde la app (usuario con sesión): crea el enlace de registro de un trabajador
  async 'reg-crear'(b, req) {
    await exigirSesion(req, 'Inicia sesión en la app para registrar celulares.');
    if (!b.trabajadorId || !b.nombre) throw new Fallo('Falta el trabajador.');
    const t = tokenNuevo();
    await guardar('reg_' + t, { trabajadorId: String(b.trabajadorId), nombre: String(b.nombre).slice(0, 80), vence: Date.now() + VENCE_REGISTRO });
    return { t };
  },
  // Celular: opciones para crear la llave
  async 'reg-opciones'(b) {
    const k = 'reg_' + limpio(b.t), r = await leer(k);
    if (!r || r.vence < Date.now()) throw new Fallo('El enlace de registro no es válido o ya venció. Pide uno nuevo.', 404);
    const opts = await generateRegistrationOptions({
      rpName: RP_NAME, rpID: RP_ID, userName: r.nombre, userDisplayName: r.nombre,
      userID: new TextEncoder().encode(r.trabajadorId), attestationType: 'none',
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
    });
    r.reto = opts.challenge; await guardar(k, r);
    return { nombre: r.nombre, opts };
  },
  // Celular: guarda la llave pública del trabajador
  async 'reg-verificar'(b) {
    const k = 'reg_' + limpio(b.t), r = await leer(k);
    if (!r || r.vence < Date.now() || !r.reto) throw new Fallo('El enlace de registro no es válido o ya venció. Pide uno nuevo.', 404);
    const v = await verifyRegistrationResponse({ response: b.resp, expectedChallenge: r.reto, expectedOrigin: ORIGIN, expectedRPID: RP_ID, requireUserVerification: true });
    if (!v.verified) throw new Fallo('No se pudo verificar la huella.');
    const c = v.registrationInfo.credential;
    const pk = (await leer('pk_' + r.trabajadorId)) || { nombre: r.nombre, creds: [] };
    pk.creds = pk.creds.filter((x) => x.id !== c.id).concat([{ id: c.id, publicKey: b64(c.publicKey), counter: c.counter, transports: c.transports || [], creada: new Date().toISOString() }]).slice(-3);
    pk.nombre = r.nombre;
    await guardar('pk_' + r.trabajadorId, pk);
    await borrar(k);
    return { ok: true, nombre: r.nombre };
  },
  // Celular: ¿esta entrega se puede confirmar con huella? Devuelve el reto
  async 'conf-opciones'(b) {
    const t = limpio(b.t), rec = await confirmaPublica(t);
    if (!rec) throw new Fallo('Enlace no encontrado.', 404);
    const opts = await opcionesHuella(rec.trabajadorId);
    if (!opts) return { sinRegistro: true };
    await guardar('reto_' + t, { reto: opts.challenge, trabajadorId: rec.trabajadorId, vence: Date.now() + VENCE_RETO });
    return { opts };
  },
  // Celular: verifica la huella y marca la entrega como confirmada
  async 'conf-verificar'(b) {
    const t = limpio(b.t), ch = await leer('reto_' + t);
    if (!ch || ch.vence < Date.now()) throw new Fallo('La verificación tardó demasiado. Intenta de nuevo.');
    await verificarHuella(ch, b.resp);
    const fecha = new Date().toISOString(), dispositivo = String(b.dispositivo || '').slice(0, 160);
    await guardar('conf_' + t, { trabajadorId: ch.trabajadorId, fecha, dispositivo });
    await borrar('reto_' + t);
    const rec = await confirmaPublica(t);
    if (rec) {
      Object.assign(rec, { estado: 'confirmada', confirmadaEn: fecha, metodo: 'huella', dispositivo });
      await db.from(PUB).upsert({ key: 'confirma_' + t, value: JSON.stringify(rec), updated_at: fecha }, { onConflict: 'key' });
    }
    return { ok: true, nombre: rec ? rec.nombre : '', fecha };
  },
  // App: confirmaciones con huella verificadas por esta función
  async 'estado'(b) {
    const ts = (Array.isArray(b.tokens) ? b.tokens : []).map(limpio).filter(Boolean).slice(0, 500);
    if (!ts.length) return { confirmadas: [] };
    const { data, error } = await db.from(PRIV).select('key,value').in('key', ts.map((t) => 'conf_' + t));
    if (error) throw error;
    return { confirmadas: (data || []).map((r) => ({ t: r.key.slice(5), trabajadorId: r.value.trabajadorId, fecha: r.value.fecha, dispositivo: r.value.dispositivo })) };
  },
  // Celular: autorizar (o rechazar) un cambio en una entrega bloqueada. La decisión queda atada al reto.
  async 'camb-opciones'(b) {
    const t = limpio(b.t), rec = await leerPublica('cambio_' + t);
    if (!rec) throw new Fallo('Enlace no encontrado.', 404);
    if (rec.estado !== 'pendiente') return { estado: rec.estado };
    const decision = b.decision === 'rechazar' ? 'rechazar' : 'aprobar';
    const opts = await opcionesHuella(rec.trabajadorId);
    if (!opts) throw new Fallo('Tu celular no está registrado. Pide a Servicios Generales que lo registre.', 403);
    await guardar('retoc_' + t, { reto: opts.challenge, trabajadorId: rec.trabajadorId, decision, vence: Date.now() + VENCE_RETO });
    return { opts };
  },
  async 'camb-verificar'(b) {
    const t = limpio(b.t), ch = await leer('retoc_' + t);
    if (!ch || ch.vence < Date.now()) throw new Fallo('La verificación tardó demasiado. Intenta de nuevo.');
    await verificarHuella(ch, b.resp);
    const fecha = new Date().toISOString(), dispositivo = String(b.dispositivo || '').slice(0, 160);
    await guardar('cambioOk_' + t, { trabajadorId: ch.trabajadorId, decision: ch.decision, fecha, dispositivo });
    await borrar('retoc_' + t);
    const rec = await leerPublica('cambio_' + t);
    if (rec) {
      Object.assign(rec, { estado: ch.decision === 'aprobar' ? 'aprobado' : 'rechazado', resueltoEn: fecha });
      await db.from(PUB).upsert({ key: 'cambio_' + t, value: JSON.stringify(rec), updated_at: fecha }, { onConflict: 'key' });
    }
    return { ok: true, decision: ch.decision, fecha };
  },
  // App: cambios autorizados o rechazados con huella (verificados por esta función)
  async 'estado-cambios'(b) {
    const ts = (Array.isArray(b.tokens) ? b.tokens : []).map(limpio).filter(Boolean).slice(0, 500);
    if (!ts.length) return { cambios: [] };
    const { data, error } = await db.from(PRIV).select('key,value').in('key', ts.map((t) => 'cambioOk_' + t));
    if (error) throw error;
    return { cambios: (data || []).map((r) => ({ t: r.key.slice(9), trabajadorId: r.value.trabajadorId, decision: r.value.decision, fecha: r.value.fecha })) };
  },
  // Tableta (con sesión): registra el rostro de un trabajador (varias muestras, sin fotos)
  async 'rostro-registrar'(b, req) {
    await exigirSesion(req);
    const ds = Array.isArray(b.descriptores) ? b.descriptores.filter(descriptorValido).slice(0, 10) : [];
    if (!b.trabajadorId || ds.length < 3) throw new Fallo('Faltan muestras del rostro. Intenta de nuevo.');
    await guardar('face_' + String(b.trabajadorId), { nombre: String(b.nombre || '').slice(0, 80), descs: ds.map((d) => d.map((x) => Math.round(x * 1e5) / 1e5)), creado: new Date().toISOString(), autorizado: !!b.autorizado });
    return { ok: true };
  },
  // Tableta (con sesión): compara un rostro con el registrado. Guarda constancia si coincide.
  async 'rostro-verificar'(b, req) {
    await exigirSesion(req);
    // Varias tomas por intento (y su promedio en "descriptor"): se usa la mejor.
    const tomas = [b.descriptor, ...(Array.isArray(b.descriptores) ? b.descriptores.slice(0, 10) : [])].filter(descriptorValido);
    if (!tomas.length) throw new Fallo('No se detectó bien el rostro. Intenta de nuevo.');
    const clave = 'face_' + String(b.trabajadorId), f = await leer(clave);
    if (!f) throw new Fallo('Esta persona no tiene rostro registrado.', 404);
    const ref = [...f.descs, ...(f.extra || [])];
    const d = Math.min(...tomas.map((t) => Math.min(...ref.map((x) => distancia(x, t)))));
    const ok = d <= UMBRAL_ROSTRO;
    let id = null;
    if (ok) {
      id = tokenNuevo();
      await guardar('rostroOk_' + id, { trabajadorId: String(b.trabajadorId), fecha: new Date().toISOString(), distancia: d, motivo: String(b.motivo || '').slice(0, 120) });
      // Aprende de las verificaciones buenas (luz y cámara reales de la tableta): guarda las 5 más recientes.
      const prom = tomas[0].map((x) => Math.round(x * 1e5) / 1e5);
      await guardar(clave, { ...f, extra: [...(f.extra || []), prom].slice(-5) });
    }
    return { ok, id, similitud: Math.max(0, Math.round((1 - d) * 100)) };
  },
  // Tableta: trabajadores con rostro registrado
  async 'rostros'(b, req) {
    await exigirSesion(req);
    const { data, error } = await db.from(PRIV).select('key').like('key', 'face_%');
    if (error) throw error;
    return { ids: (data || []).map((r) => r.key.slice(5)) };
  },
  // App: trabajadores con celular registrado
  async 'registrados'() {
    const { data, error } = await db.from(PRIV).select('key').like('key', 'pk_%');
    if (error) throw error;
    return { ids: (data || []).map((r) => r.key.slice(3)) };
  },
};

async function handler(req) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  let status = 200, out;
  try {
    const b = await req.json();
    const fn = acciones[b && b.accion];
    if (!fn) throw new Fallo('Acción no válida.');
    out = await fn(b, req);
  } catch (e) {
    status = e.status || 500;
    out = { error: e.status ? e.message : 'Error del servidor. Intenta de nuevo.' };
    if (!e.status) console.error(e);
  }
  return new Response(JSON.stringify(out), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

Deno.serve(handler);
