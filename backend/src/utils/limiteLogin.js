// Límite de intentos fallidos de inicio de sesión (en memoria del proceso).
//   - Por email: LOGIN_MAX_INTENTOS fallos (5) dentro de la ventana bloquean el ingreso con ese
//     email durante LOGIN_BLOQUEO_MIN minutos (15), aunque después se use la contraseña correcta.
//     Un ingreso correcto borra los fallos de ese email.
//   - Por conexión (IP): LOGIN_MAX_INTENTOS_IP fallos (100) frenan a quien prueba muchos emails
//     distintos. Es alto a propósito: detrás de un proxy todo un colegio puede compartir la IP.
// Se reinicia al reiniciar el backend (no se guarda en la base).
const { HttpError } = require('./httpError');

const entero = (v, def, min = 1) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min ? n : def;
};
const config = () => ({
  maxEmail: entero(process.env.LOGIN_MAX_INTENTOS, 5),
  maxIp: entero(process.env.LOGIN_MAX_INTENTOS_IP, 100),
  bloqueoMs: entero(process.env.LOGIN_BLOQUEO_MIN, 15) * 60000,
});
const VENTANA_MS = 15 * 60000;

// clave -> { fallos: [timestamps], bloqueadoHasta }
const registro = new Map();

function limpiarViejos(ahora) {
  if (registro.size < 5000) return;
  for (const [k, r] of registro) {
    if (r.bloqueadoHasta < ahora && !r.fallos.some((t) => ahora - t < VENTANA_MS)) registro.delete(k);
  }
}

const minutos = (ms) => {
  const m = Math.max(1, Math.ceil(ms / 60000));
  return m === 1 ? '1 minuto' : `${m} minutos`;
};

function errorBloqueo(restanteMs, porEmail) {
  const m = minutos(restanteMs);
  return new HttpError(429,
    porEmail
      ? `Demasiados intentos fallidos con este email. Por seguridad, el ingreso queda bloqueado ${m}. Esperá o usá "¿Olvidaste tu contraseña?".`
      : `Demasiados intentos fallidos desde esta conexión. Esperá ${m} e intentá de nuevo.`,
    { codigo: 'DEMASIADOS_INTENTOS', reintentar_en_segundos: Math.ceil(restanteMs / 1000) });
}

// Antes de verificar la contraseña: si el email o la conexión están bloqueados, se corta acá.
function verificar(email, ip, res) {
  const ahora = Date.now();
  for (const [clave, porEmail] of [[`email:${email}`, true], [`ip:${ip}`, false]]) {
    const r = registro.get(clave);
    if (r && r.bloqueadoHasta > ahora) {
      const restante = r.bloqueadoHasta - ahora;
      res?.setHeader('Retry-After', String(Math.ceil(restante / 1000)));
      throw errorBloqueo(restante, porEmail);
    }
  }
}

function sumar(clave, maximo, ahora, bloqueoMs) {
  const r = registro.get(clave) || { fallos: [], bloqueadoHasta: 0 };
  r.fallos = r.fallos.filter((t) => ahora - t < VENTANA_MS);
  r.fallos.push(ahora);
  if (r.fallos.length >= maximo) {
    r.bloqueadoHasta = ahora + bloqueoMs;
    r.fallos = [];
  }
  registro.set(clave, r);
  return r;
}

// Registra un intento fallido. Devuelve cuántos intentos le quedan a ese email antes del
// bloqueo (0 si acaba de quedar bloqueado).
function registrarFallo(email, ip) {
  const ahora = Date.now();
  const { maxEmail, maxIp, bloqueoMs } = config();
  limpiarViejos(ahora);
  sumar(`ip:${ip}`, maxIp, ahora, bloqueoMs);
  const r = sumar(`email:${email}`, maxEmail, ahora, bloqueoMs);
  return r.bloqueadoHasta > ahora ? 0 : maxEmail - r.fallos.length;
}

// Ingreso correcto: se olvidan los fallos de ese email (los de la conexión siguen contando).
function registrarExito(email) {
  registro.delete(`email:${email}`);
}

module.exports = { verificar, registrarFallo, registrarExito, errorBloqueo };
