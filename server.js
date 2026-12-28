const express = require('express');
const path = require('path');
const fs = require('fs');
const os = require('os');
const multer = require('multer');

const { openDatabase, initSchema } = require('./lib/db');
const createReceitasRouter = require('./modulos/receitas/receitas.routes');
const createVitrineRouter = require('./modulos/vitrine/vitrine.routes');
const createAuthRouter = require('./modulos/auth/auth.routes');
const { attachUser, requireAuth, ensureDefaultAdmin } = require('./modulos/auth/auth.routes');

const ROOT_DIR = path.resolve(__dirname);

function createApp(options = {}) {
  const isVercel = process.env.VERCEL === '1';
  const rootDir = options.rootDir ? path.resolve(options.rootDir) : ROOT_DIR;
  const dbPath = options.dbPath
    ? path.resolve(options.dbPath)
    : (isVercel ? path.join(os.tmpdir(), 'site-receitas.db') : path.resolve(rootDir, 'database', 'receitas.db'));
  const uploadsDir = options.uploadsDir ? path.resolve(options.uploadsDir) : path.join(os.tmpdir(), 'site-receitas-uploads');

  try { fs.mkdirSync(path.dirname(dbPath), { recursive: true }); } catch (_) {}
  try { fs.mkdirSync(uploadsDir, { recursive: true }); } catch (_) {}
  if (!isVercel) {
    try { fs.mkdirSync(path.join(rootDir, 'public', 'uploads', 'galeria'), { recursive: true }); } catch (_) {}
    try { fs.mkdirSync(path.join(rootDir, 'public', 'uploads', 'receitas'), { recursive: true }); } catch (_) {}
  }

  const app = express();
  const upload = multer({
    dest: uploadsDir,
    limits: { fileSize: 10 * 1024 * 1024 },
  });

  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  app.use(attachUser);

  // Arquivos compartilhados (site-nav.css, index portal, uploads servidos, etc.)
  // index:false evita que express.static sirva public/index.html automaticamente em GET /
  app.use(express.static(path.join(rootDir, 'public'), { index: false }));
  // Compatibilidade: uploads legados salvos fora de public/uploads
  app.use('/uploads', express.static(uploadsDir, { index: false }));
  // Módulos (cada um com seu public isolado)
  app.use('/auth', express.static(path.join(rootDir, 'modulos', 'auth', 'public'), { index: false }));
  app.use(express.static(path.join(rootDir, 'modulos', 'auth', 'public'), { index: false }));

  app.get(['/login', '/login.html'], (req, res) => {
    if (req.user) {
      const next = String(req.query.next || '').trim();
      const safeNext = (next && next.startsWith('/') && !next.startsWith('//')) ? next : '/';
      return res.redirect(safeNext);
    }
    return res.sendFile(path.join(rootDir, 'modulos', 'auth', 'public', 'login.html'));
  });

  const receitasPublicStatic = express.static(path.join(rootDir, 'modulos', 'receitas', 'public'), { index: false });
  const vitrinePublicStatic = express.static(path.join(rootDir, 'modulos', 'vitrine', 'public'), { index: false });

  function protectReceitasHtml(req, res, next) {
    if (!req.user) return res.redirect('/');
    return next();
  }

  // Raiz e vitrine pública: servem a vitrine diretamente (URL limpa em /)
  app.get('/', (_req, res) => {
    return res.sendFile(path.join(rootDir, 'modulos', 'vitrine', 'public', 'galeria.html'));
  });
  app.get('/galeria.html', (_req, res) => {
    return res.redirect(301, '/');
  });

  // Portal inicial: somente usuário autenticado. Visitante é redirecionado para a vitrine.
  app.get('/index.html', (req, res) => {
    if (!req.user) return res.redirect('/');
    return res.sendFile(path.join(rootDir, 'public', 'index.html'));
  });

  app.get('/receitas.html', (req, res) => {
    if (!req.user) return res.redirect('/');
    return res.sendFile(path.join(rootDir, 'modulos', 'receitas', 'public', 'receitas.html'));
  });

  app.use('/receitas', protectReceitasHtml, receitasPublicStatic);
  app.use('/vitrine', vitrinePublicStatic);

  // Compatibilidade de rotas diretas para arquivos dos módulos (não expõe receitas.html sem login)
  app.use((req, res, next) => {
    const p = String(req.path || '');
    if (p === '/receitas.html' || p.endsWith('/receitas.html')) {
      if (!req.user) return res.redirect('/');
      return res.sendFile(path.join(rootDir, 'modulos', 'receitas', 'public', 'receitas.html'));
    }
    if (p === '/galeria.html') {
      return res.redirect(301, '/');
    }
    return next();
  });
  app.use(receitasPublicStatic);
  app.use(vitrinePublicStatic);

  const db = options.db || openDatabase(dbPath, { useTurso: !options.dbPath });
  const ready = initSchema(db)
    .then(() => ensureDefaultAdmin(db))
    .catch((err) => {
      console.error('Erro ao inicializar banco/autenticação:', err && err.message ? err.message : err);
    });

  app.use('/api/auth', createAuthRouter(db, { disableRateLimit: options.disableRateLimit }));
  app.use('/api/galeria', createVitrineRouter(db, { rootDir, requireAuth, disableRateLimit: options.disableRateLimit }));
  app.use('/api', requireAuth, createReceitasRouter(db, { upload, rootDir }));

  app.locals.db = db;
  app.locals.ready = ready;

  return { app, db, ready };
}

if (require.main === module && process.env.VERCEL !== '1') {
  const PORT = process.env.PORT || 3000;
  const { app } = createApp();
  app.listen(PORT, () => {
    console.log(`Servidor rodando em http://localhost:${PORT}`);
  });
}

let cachedDefaultApp = null;
async function vercelHandler(req, res) {
  if (!cachedDefaultApp) {
    const instance = createApp();
    await instance.ready;
    cachedDefaultApp = instance.app;
  }
  return cachedDefaultApp(req, res);
}
vercelHandler.createApp = createApp;

module.exports = vercelHandler;
