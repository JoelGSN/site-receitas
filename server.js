const express = require('express');
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();
const multer = require('multer');

const createReceitasRouter = require('./modulos/receitas/receitas.routes');
const createVitrineRouter = require('./modulos/vitrine/vitrine.routes');
const createAuthRouter = require('./modulos/auth/auth.routes');
const { attachUser, requireAuth, ensureDefaultAdmin } = require('./modulos/auth/auth.routes');

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT_DIR = path.resolve(__dirname);
const DB_PATH = path.resolve(ROOT_DIR, 'receitas.db');
const UPLOADS_DIR = path.resolve(ROOT_DIR, 'uploads');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(path.join(ROOT_DIR, 'public', 'uploads', 'galeria'), { recursive: true });
fs.mkdirSync(path.join(ROOT_DIR, 'public', 'uploads', 'receitas'), { recursive: true });

const upload = multer({ dest: UPLOADS_DIR });

app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(attachUser);

// Arquivos compartilhados (site-nav.css, index portal, uploads servidos, etc.)
// index:false evita que express.static sirva public/index.html automaticamente em GET /
app.use(express.static(path.join(ROOT_DIR, 'public'), { index: false }));
// Compatibilidade: uploads legados salvos fora de public/uploads
app.use('/uploads', express.static(path.join(ROOT_DIR, 'uploads'), { index: false }));
// Modulos (cada um com seu public isolado)
app.use('/auth', express.static(path.join(ROOT_DIR, 'modulos', 'auth', 'public'), { index: false }));
app.use(express.static(path.join(ROOT_DIR, 'modulos', 'auth', 'public'), { index: false }));
app.get(['/login', '/login.html'], (req, res) => {
  if (req.user) {
    const next = String(req.query.next || '').trim();
    const safeNext = (next && next.startsWith('/') && !next.startsWith('//')) ? next : '/';
    return res.redirect(safeNext);
  }
  return res.sendFile(path.join(ROOT_DIR, 'modulos', 'auth', 'public', 'login.html'));
});

const receitasPublicStatic = express.static(path.join(ROOT_DIR, 'modulos', 'receitas', 'public'), { index: false });
const vitrinePublicStatic = express.static(path.join(ROOT_DIR, 'modulos', 'vitrine', 'public'), { index: false });

function protectReceitasHtml(req, res, next) {
  if (!req.user) return res.redirect('/');
  return next();
}

// Raiz e vitrine publica: servem a vitrine diretamente (URL limpa em /)
app.get('/', (_req, res) => {
  return res.sendFile(path.join(ROOT_DIR, 'modulos', 'vitrine', 'public', 'galeria.html'));
});
app.get('/galeria.html', (_req, res) => {
  return res.redirect(301, '/');
});

// Portal inicial: somente usuario autenticado. Visitante e redirecionado para a vitrine.
app.get('/index.html', (req, res) => {
  if (!req.user) return res.redirect('/');
  return res.sendFile(path.join(ROOT_DIR, 'public', 'index.html'));
});

app.get('/receitas.html', (req, res) => {
  if (!req.user) return res.redirect('/');
  return res.sendFile(path.join(ROOT_DIR, 'modulos', 'receitas', 'public', 'receitas.html'));
});

app.use('/receitas', protectReceitasHtml, receitasPublicStatic);
app.use('/vitrine', vitrinePublicStatic);

// Compatibilidade de rotas diretas para arquivos dos modulos (nao expoe receitas.html sem login)
app.use((req, res, next) => {
  const p = String(req.path || '');
  if (p === '/receitas.html') {
    if (!req.user) return res.redirect('/');
    return res.sendFile(path.join(ROOT_DIR, 'modulos', 'receitas', 'public', 'receitas.html'));
  }
  if (p === '/galeria.html') {
    return res.redirect(301, '/');
  }
  return next();
});
app.use((req, res, next) => {
  const p = String(req.path || '');
  if (p === '/receitas.html' || p.endsWith('/receitas.html')) {
    if (!req.user) return res.redirect('/');
  }
  return receitasPublicStatic(req, res, next);
});
app.use(vitrinePublicStatic);

const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('Erro ao abrir o banco de dados:', DB_PATH, err.message);
  } else {
    console.log('Banco de dados vinculado:', DB_PATH);
  }
});

db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS receitas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      titulo TEXT NOT NULL,
      categoria TEXT NOT NULL,
      rendimento TEXT DEFAULT '',
      ingredientes_busca TEXT DEFAULT '',
      ingredientes_exibicao TEXT DEFAULT '',
      modo_preparo TEXT DEFAULT '',
      imagem_url TEXT DEFAULT ''
    )
  `);
  db.run(`ALTER TABLE receitas ADD COLUMN rendimento TEXT DEFAULT ''`, () => {});
  db.run(`ALTER TABLE receitas ADD COLUMN data_inclusao TEXT`, () => {
    db.run(
      `UPDATE receitas
       SET data_inclusao = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-' || ((SELECT MAX(id) FROM receitas) - id) || ' seconds')
       WHERE data_inclusao IS NULL OR TRIM(data_inclusao) = ''`
    );
  });

  db.run(`
    CREATE TABLE IF NOT EXISTS galeria_submenus (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT UNIQUE NOT NULL,
      criado_em TEXT
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS galeria_fotos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      titulo TEXT NOT NULL,
      submenu_id INTEGER,
      descricao TEXT,
      imagem_url TEXT NOT NULL,
      criado_em TEXT
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      nome TEXT,
      criado_em DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `, (err) => {
    if (err) {
      console.error('Erro ao criar tabela usuarios:', err.message);
      return;
    }
    ensureDefaultAdmin(db).catch((e) => {
      console.error('Erro ao preparar autenticação:', e && e.message ? e.message : e);
    });
  });
});

app.use('/api/auth', createAuthRouter(db));
app.use('/api/galeria', createVitrineRouter(db, { rootDir: ROOT_DIR, requireAuth }));
app.use('/api', requireAuth, createReceitasRouter(db, { upload }));

app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
});
