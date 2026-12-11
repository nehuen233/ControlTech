const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const BCRYPT_RE = /^\$2[aby]\$\d{2}\$/;

// Bases cargadas con scripts SQL viejos pueden tener contraseñas en texto plano. Se admiten
// ambos formatos para no dejar a nadie afuera, pero al ingresar con la contraseña correcta
// el login la vuelve a guardar con bcrypt (ver authController). Las cuentas nuevas siempre
// se guardan con bcrypt.
async function verificarContrasena(ingresada, almacenada) {
  if (typeof ingresada !== 'string' || typeof almacenada !== 'string') return false;
  if (BCRYPT_RE.test(almacenada)) return bcrypt.compare(ingresada, almacenada);
  const a = Buffer.from(ingresada);
  const b = Buffer.from(almacenada);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const hashContrasena = (plano) => bcrypt.hash(plano, 10);

// true si la contraseña guardada ya es un hash bcrypt (y no texto plano).
const esHashBcrypt = (almacenada) => typeof almacenada === 'string' && BCRYPT_RE.test(almacenada);

// Huella corta de la contraseña guardada: viaja en el token de sesion. Si el administrador
// cambia la contraseña, la huella deja de coincidir y las sesiones anteriores se cierran.
const huellaContrasena = (almacenada) => crypto.createHash('sha256').update(String(almacenada)).digest('hex').slice(0, 16);

// Contraseña temporal legible para que el administrador se la comunique al usuario.
function generarTemporal() {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
  const numeros = '23456789';
  const elegir = (set, n) => Array.from({ length: n }, () => set[crypto.randomInt(set.length)]).join('');
  return `${elegir(letras, 4)}-${elegir(numeros, 4)}-${elegir(letras, 2)}`;
}

module.exports = { verificarContrasena, hashContrasena, esHashBcrypt, huellaContrasena, generarTemporal };
