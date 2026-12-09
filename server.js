const express = require('express');
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();
const multer = require('multer');

const createReceitasRouter = require('./modulos/receitas/receitas.routes');
const createVitrineRouter = require('./modulos/vitrine/vitrine.routes');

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

// Arquivos compartilhados (site-nav.css, index portal, uploads servidos, etc.)
app.use(express.static(path.join(ROOT_DIR, 'public')));
// Compatibilidade: uploads legados salvos fora de public/uploads
app.use('/uploads', express.static(path.join(ROOT_DIR, 'uploads')));
// Modulos (cada um com seu public isolado)
app.use('/receitas', express.static(path.join(ROOT_DIR, 'modulos', 'receitas', 'public')));
app.use('/vitrine', express.static(path.join(ROOT_DIR, 'modulos', 'vitrine', 'public')));
// Compatibilidade de rotas diretas para arquivos dos modulos
app.use(express.static(path.join(ROOT_DIR, 'modulos', 'receitas', 'public')));
app.use(express.static(path.join(ROOT_DIR, 'modulos', 'vitrine', 'public')));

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
});

app.use('/api/galeria', createVitrineRouter(db, { rootDir: ROOT_DIR }));
app.use('/api', createReceitasRouter(db, { upload }));

app.get('/', (req, res) => {
  res.sendFile(path.join(ROOT_DIR, 'public', 'index.html'));
});

app.get('/index.html', (req, res) => {
  res.sendFile(path.join(ROOT_DIR, 'public', 'index.html'));
});

app.get('/receitas.html', (req, res) => {
  res.sendFile(path.join(ROOT_DIR, 'modulos', 'receitas', 'public', 'receitas.html'));
});

app.get('/galeria.html', (req, res) => {
  res.sendFile(path.join(ROOT_DIR, 'modulos', 'vitrine', 'public', 'galeria.html'));
});

app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
});
