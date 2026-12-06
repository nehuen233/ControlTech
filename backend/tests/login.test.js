// Límite de intentos fallidos del inicio de sesión: bloqueo por email después de 5 fallos,
// aviso de intentos restantes, bloqueo aunque después se use la contraseña correcta, y
// reinicio de la cuenta de fallos al ingresar bien. Crea su propia institución por la API del
// SUPERADMIN. Requiere el backend corriendo con los valores por defecto (LOGIN_MAX_INTENTOS=5).
require('dotenv').config({ quiet: true });
const { test, before } = require('node:test');
const assert = require('node:assert/strict');

const API = process.env.API_URL || `http://localhost:${process.env.PORT || 4000}/api`;
const SUFIJO = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
const CLAVE = 'Clave-Login-2026';
const MAX = Number(process.env.LOGIN_MAX_INTENTOS || 5);
const A = `admin.a.${SUFIJO}@login.test`;
const B = `admin.b.${SUFIJO}@login.test`;

async function login(email, contrasena) {
  const res = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, contrasena }) });
  return { status: res.status, data: await res.json().catch(() => null), retryAfter: res.headers.get('retry-after') };
}

before(async () => {
  assert.ok(process.env.SUPERADMIN_EMAIL && process.env.SUPERADMIN_PASSWORD, 'Configurá SUPERADMIN_EMAIL y SUPERADMIN_PASSWORD en backend/.env.');
  const sa = await login(process.env.SUPERADMIN_EMAIL, process.env.SUPERADMIN_PASSWORD);
  assert.equal(sa.status, 200, JSON.stringify(sa.data));
  for (const [email, n] of [[A, 'A'], [B, 'B']]) {
    const r = await fetch(`${API}/plataforma/instituciones`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sa.data.token}` },
      body: JSON.stringify({ nombre: `Login ${n} ${SUFIJO}`, administrador: { nombre: 'Admin', apellido: n, email, contrasena: CLAVE } }),
    });
    assert.equal(r.status, 201);
  }
});

test(`después de ${MAX} contraseñas incorrectas el email queda bloqueado, aunque después se use la correcta`, async () => {
  for (let i = 1; i < MAX; i += 1) {
    const r = await login(A, 'incorrecta');
    assert.equal(r.status, 401, `intento ${i}`);
    assert.equal(r.data.detalles.campo, 'contrasena');
    assert.equal(r.data.detalles.intentos_restantes, MAX - i);
    if (MAX - i <= 2) assert.match(r.data.error, /antes de que el ingreso se bloquee/, 'avisa cuando quedan pocos intentos');
    else assert.equal(r.data.error, 'La contraseña es incorrecta.');
  }
  const ultimo = await login(A, 'incorrecta');
  assert.equal(ultimo.status, 429, 'el intento que llega al límite ya informa el bloqueo');
  assert.equal(ultimo.data.detalles.codigo, 'DEMASIADOS_INTENTOS');
  assert.ok(ultimo.data.detalles.reintentar_en_segundos > 0);
  assert.ok(Number(ultimo.retryAfter) > 0, 'encabezado Retry-After');
  const correcta = await login(A, CLAVE);
  assert.equal(correcta.status, 429, 'bloqueado aunque la contraseña sea correcta');
  assert.match(correcta.data.error, /Olvidaste tu contraseña/);
});

test('el bloqueo es solo para ese email: otra cuenta ingresa normalmente', async () => {
  const r = await login(B, CLAVE);
  assert.equal(r.status, 200);
  assert.ok(r.data.token);
});

test('ingresar bien reinicia la cuenta de fallos', async () => {
  for (let i = 0; i < MAX - 1; i += 1) assert.equal((await login(B, 'mala')).status, 401);
  assert.equal((await login(B, CLAVE)).status, 200);
  for (let i = 0; i < MAX - 1; i += 1) {
    const r = await login(B, 'mala');
    assert.equal(r.status, 401, `después del ingreso correcto vuelve a tener ${MAX} intentos`);
  }
  assert.equal((await login(B, CLAVE)).status, 200);
});

test('un email inexistente también se bloquea tras varios intentos', async () => {
  const nadie = `nadie.${SUFIJO}@login.test`;
  for (let i = 1; i < MAX; i += 1) assert.equal((await login(nadie, 'x')).data.detalles.campo, 'email');
  // El intento que llega al límite todavía responde 401; el siguiente ya está bloqueado.
  await login(nadie, 'x');
  const r = await login(nadie, 'x');
  assert.equal(r.status, 429);
  assert.equal(r.data.detalles.codigo, 'DEMASIADOS_INTENTOS');
});
