const express = require('express');
const crypto = require('crypto');
const { dbGet, dbRun } = require('../../lib/db');
const { createRateLimiter } = require('../../lib/rateLimit');

const COOKIE_NAME = 'site_receitas_session';
const SESSION_DAYS = 7;
const SESSION_MAX_AGE = SESSION_DAYS * 24 * 60 * 60;
const DEV_FALLBACK_SECRET = 'site-receitas-dev-secret-change-me';
let warnedMissingSecret = false;

function b64urlEncode(input) {
  return Buffer.from(input).toString('base64url');
}
function b64urlDecode(input) {
  return Buffer.from(String(input || ''), 'base64url').toString('utf8');
}

function getSecret() {
  const configured = String(process.env.AUTH_SECRET || process.env.SESSION_SECRET || '').trim();
  if (configured) return configured;
  if (!warnedMissingSecret && (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1')) {
    warnedMissingSecret = true;
    console.warn('[auth] AVISO: AUTH_SECRET não definido em produção. Configure AUTH_SECRET nas variáveis de ambiente.');
  }
  return DEV_FALLBACK_SECRET;
}

function signPayload(payloadB64) {
  return crypto.createHmac('sha256', getSecret()).update(payloadB64).digest('base64url');
}

function safeEqual(a, b) {
  const aa = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  if (aa.length !== bb.length) return false;
  return crypto.timingSafeEqual(aa, bb);
}

function parseCookies(req) {
  const header = String((req.headers && req.headers.cookie) || '');
  const out = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx <= 0) return;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) return;
    try { out[key] = decodeURIComponent(val); } catch (_) { out[key] = val; }
  });
  return out;
}

function serializeCookie(name, value, options) {
  const opts = options || {};
  let cookie = `${name}=${encodeURIComponent(value || '')}`;
  if (opts.maxAge !== undefined) cookie += `; Max-Age=${opts.maxAge}`;
  cookie += `; Path=${opts.path || '/'}`;
  if (opts.httpOnly !== false) cookie += '; HttpOnly';
  cookie += `; SameSite=${opts.sameSite || 'Lax'}`;
  if (opts.secure) cookie += '; Secure';
  return cookie;
}

function setSessionCookie(res, req, payload) {
  const data = {
    sub: payload.id,
    username: payload.username,
    nome: payload.nome || '',
    exp: Date.now() + (SESSION_MAX_AGE * 1000),
  };
  const payloadB64 = b64urlEncode(JSON.stringify(data));
  const sig = signPayload(payloadB64);
  const secure = (req.protocol === 'https') || String(req.headers['x-forwarded-proto'] || '').includes('https');
  res.setHeader('Set-Cookie', serializeCookie(COOKIE_NAME, `${payloadB64}.${sig}`, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_MAX_AGE,
    secure,
  }));
}

function clearSessionCookie(res, req) {
  const secure = (req.protocol === 'https') || String(req.headers['x-forwarded-proto'] || '').includes('https');
  res.setHeader('Set-Cookie', serializeCookie(COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: 0,
    secure,
  }));
}

function readSession(req) {
  const cookies = parseCookies(req);
  const token = String(cookies[COOKIE_NAME] || '');
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const expected = signPayload(payloadB64);
  if (!safeEqual(sig, expected)) return null;
  let data;
  try { data = JSON.parse(b64urlDecode(payloadB64)); } catch (_) { return null; }
  if (!data || !data.username || !data.exp) return null;
  if (Number(data.exp) <= Date.now()) return null;
  return {
    id: data.sub,
    username: String(data.username),
    nome: String(data.nome || ''),
    exp: Number(data.exp),
  };
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  const raw = String(stored || '');
  const parts = raw.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = parts[1];
  const expected = Buffer.from(parts[2], 'hex');
  const actual = crypto.scryptSync(String(password), salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

// dbGet / dbRun importados de ../../lib/db

async function ensureUsuariosTable(db) {
  await dbRun(db, `
    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      nome TEXT,
      criado_em DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

async function countUsers(db) {
  const row = await dbGet(db, 'SELECT COUNT(*) AS total FROM usuarios');
  return Number((row && row.total) || 0);
}

async function hasAnyUser(db) {
  return (await countUsers(db)) > 0;
}

async function cleanupLegacyDefaultAdmin(db) {
  await ensureUsuariosTable(db);
  const total = await countUsers(db);
  if (total !== 1) return;
  const row = await dbGet(db, 'SELECT id, username, password_hash FROM usuarios ORDER BY id ASC LIMIT 1');
  if (!row) return;
  const username = String(row.username || '').trim().toLowerCase();
  if (username !== 'admin') return;
  let isDefault = false;
  try { isDefault = verifyPassword('admin123', row.password_hash); } catch (_) { isDefault = false; }
  if (!isDefault) return;
  await dbRun(db, 'DELETE FROM usuarios WHERE id = ?', [row.id]);
  console.log('[auth] Usuário admin padrão antigo removido. Primeiro acesso liberado para definir senha.');
}

async function ensureAuthReady(db) {
  await ensureUsuariosTable(db);
  await cleanupLegacyDefaultAdmin(db);
}

function attachUser(req, _res, next) {
  try {
    const session = readSession(req);
    req.user = session ? { id: session.id, username: session.username, nome: session.nome } : null;
  } catch (_) {
    req.user = null;
  }
  next();
}

function isApiRequest(req) {
  const path = String((req.originalUrl || req.url || '')).toLowerCase();
  return path.startsWith('/api/');
}

function requireAuth(req, res, next) {
  if (req.user && req.user.username) return next();
  if (isApiRequest(req)) return res.status(401).json({ error: 'Autenticação necessária.' });
  const nextUrl = encodeURIComponent(req.originalUrl || '/receitas.html');
  return res.redirect(`/login.html?next=${nextUrl}`);
}

module.exports = function createAuthRouter(db, options = {}) {
  const router = express.Router();
  const disableRateLimit = Boolean(options.disableRateLimit);
  const authLimiter = createRateLimiter({
    limit: options.authRateLimit || 10,
    windowMs: options.authRateWindowMs || (5 * 60 * 1000),
  });
  const limitAuth = disableRateLimit
    ? (_req, _res, next) => next()
    : authLimiter.middleware('Muitas tentativas de autenticação. Aguarde alguns minutos e tente novamente.');

  ensureAuthReady(db).catch((err) => {
    console.error('[auth] Erro ao preparar autenticação:', err && err.message ? err.message : err);
  });

  router.get('/setup-status', async (_req, res) => {
    try {
      await ensureAuthReady(db);
      const needsSetup = !(await hasAnyUser(db));
      return res.json({ needsSetup });
    } catch (err) {
      console.error('[auth] Erro em /setup-status:', err && err.message ? err.message : err);
      return res.status(500).json({ needsSetup: false, error: 'Erro ao verificar configuração.' });
    }
  });

  router.post('/setup', limitAuth, async (req, res) => {
    try {
      await ensureAuthReady(db);
      const alreadyConfigured = await hasAnyUser(db);
      if (alreadyConfigured) {
        return res.status(403).json({ ok: false, error: 'A senha do administrador já foi configurada. Faça login.' });
      }
      const nome = String((req.body && req.body.nome) || '').trim();
      const username = String((req.body && req.body.username) || '').trim();
      const password = String((req.body && req.body.password) || '');
      const confirmPassword = String((req.body && req.body.confirmPassword) || '');

      if (!nome || !username || !password || !confirmPassword) {
        return res.status(400).json({ ok: false, error: 'Preencha nome, usuário, senha e confirmação.' });
      }
      if (username.length < 3) {
        return res.status(400).json({ ok: false, error: 'O usuário deve ter pelo menos 3 caracteres.' });
      }
      if (password.length < 6) {
        return res.status(400).json({ ok: false, error: 'A senha deve ter pelo menos 6 caracteres.' });
      }
      if (password !== confirmPassword) {
        return res.status(400).json({ ok: false, error: 'A confirmação de senha não confere.' });
      }

      const passwordHash = hashPassword(password);
      const result = await dbRun(
        db,
        'INSERT INTO usuarios (username, password_hash, nome) VALUES (?, ?, ?)',
        [username, passwordHash, nome]
      );
      const user = { id: result.lastID, username, nome };
      setSessionCookie(res, req, user);
      return res.json({ ok: true, user: { username: user.username, nome: user.nome } });
    } catch (err) {
      const msg = String((err && err.message) || '');
      if (msg.toLowerCase().includes('unique')) {
        return res.status(409).json({ ok: false, error: 'Esse nome de usuário já está em uso.' });
      }
      console.error('[auth] Erro no setup:', err && err.message ? err.message : err);
      return res.status(500).json({ ok: false, error: 'Erro ao configurar acesso.' });
    }
  });

  router.post('/login', limitAuth, async (req, res) => {
    try {
      await ensureAuthReady(db);
      const needsSetup = !(await hasAnyUser(db));
      if (needsSetup) {
        return res.status(409).json({ ok: false, needsSetup: true, error: 'Nenhum administrador configurado. Crie sua senha primeiro.' });
      }
      const username = String((req.body && req.body.username) || '').trim();
      const password = String((req.body && req.body.password) || '');
      if (!username || !password) {
        return res.status(400).json({ ok: false, error: 'Informe usuário e senha.' });
      }
      const user = await dbGet(db, 'SELECT id, username, password_hash, nome FROM usuarios WHERE LOWER(username) = LOWER(?) LIMIT 1', [username]);
      if (!user || !verifyPassword(password, user.password_hash)) {
        return res.status(401).json({ ok: false, error: 'Usuário ou senha inválidos.' });
      }
      setSessionCookie(res, req, { id: user.id, username: user.username, nome: user.nome || '' });
      return res.json({ ok: true, user: { username: user.username, nome: user.nome || '' } });
    } catch (err) {
      console.error('[auth] Erro no login:', err && err.message ? err.message : err);
      return res.status(500).json({ ok: false, error: 'Erro ao entrar.' });
    }
  });

  router.post('/logout', (req, res) => {
    clearSessionCookie(res, req);
    return res.json({ ok: true });
  });

  router.get('/me', (req, res) => {
    if (req.user && req.user.username) {
      return res.json({ authenticated: true, user: { username: req.user.username, nome: req.user.nome || '' } });
    }
    return res.json({ authenticated: false });
  });

  router.post('/change-password', requireAuth, limitAuth, async (req, res) => {
    try {
      const currentPassword = String((req.body && req.body.currentPassword) || '');
      const newPassword = String((req.body && req.body.newPassword) || '');
      const confirmNewPassword = String((req.body && req.body.confirmNewPassword) || '');

      if (!currentPassword || !newPassword || !confirmNewPassword) {
        return res.status(400).json({ ok: false, error: 'Preencha a senha atual, a nova senha e a confirmação.' });
      }
      if (newPassword.length < 6) {
        return res.status(400).json({ ok: false, error: 'A nova senha deve ter pelo menos 6 caracteres.' });
      }
      if (newPassword !== confirmNewPassword) {
        return res.status(400).json({ ok: false, error: 'A confirmação da nova senha não confere.' });
      }
      if (currentPassword === newPassword) {
        return res.status(400).json({ ok: false, error: 'A nova senha deve ser diferente da senha atual.' });
      }

      const user = await dbGet(db, 'SELECT id, username, password_hash, nome FROM usuarios WHERE id = ? LIMIT 1', [req.user.id]);
      if (!user) {
        clearSessionCookie(res, req);
        return res.status(401).json({ ok: false, error: 'Sessão inválida. Faça login novamente.' });
      }
      if (!verifyPassword(currentPassword, user.password_hash)) {
        return res.status(401).json({ ok: false, error: 'Senha atual incorreta.' });
      }

      const newHash = hashPassword(newPassword);
      await dbRun(db, 'UPDATE usuarios SET password_hash = ? WHERE id = ?', [newHash, user.id]);
      setSessionCookie(res, req, { id: user.id, username: user.username, nome: user.nome || '' });
      return res.json({ ok: true, message: 'Senha alterada com sucesso.' });
    } catch (err) {
      console.error('[auth] Erro ao trocar senha:', err && err.message ? err.message : err);
      return res.status(500).json({ ok: false, error: 'Erro ao alterar a senha.' });
    }
  });

  return router;
};

module.exports.attachUser = attachUser;
module.exports.requireAuth = requireAuth;
module.exports.ensureDefaultAdmin = ensureAuthReady;
module.exports.ensureAuthReady = ensureAuthReady;
