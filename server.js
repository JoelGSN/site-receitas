const express = require('express');
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();
const multer = require('multer');
const csv = require('csv-parser');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'receitas.db');
const UPLOADS_DIR = path.join(__dirname, 'uploads');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const upload = multer({ dest: UPLOADS_DIR });

app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const db = new sqlite3.Database(DB_PATH);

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
});

function normalizeText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function normalizeIngredientRow(item) {
  if (!item || typeof item !== 'object') return null;
  const secao = String(item.secao || item.grupo || '').trim();
  const ingrediente = String(item.ingrediente || item.nome || item.item || '').trim();
  const quantidade = String(item.quantidade || item.qtd || '').trim();
  const medida = String(item.medida || item.unidade || '').trim();
  if (!ingrediente && !quantidade && !medida && !secao) return null;
  if (!ingrediente) return null;
  return { secao, ingrediente, quantidade, medida };
}

function normalizeIngredientesExibicao(value) {
  if (Array.isArray(value)) {
    const items = value.map(normalizeIngredientRow).filter(Boolean);
    return items.length ? JSON.stringify(items) : '';
  }
  const str = String(value || '').trim();
  if (!str) return '';
  if (str.startsWith('[')) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) {
        const items = parsed.map(normalizeIngredientRow).filter(Boolean);
        return items.length ? JSON.stringify(items) : '';
      }
    } catch (_) { /* texto legado */ }
  }
  return str; // compatibilidade com texto antigo
}

function deriveIngredientesBusca(ingredientesExibicao, fallback) {
  const fb = String(fallback || '').trim();
  const raw = String(ingredientesExibicao || '').trim();
  if (raw.startsWith('[')) {
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        const names = arr.map((i) => String((i && (i.ingrediente || i.nome || i.item)) || '').trim()).filter(Boolean);
        if (names.length) return names.join(', ').toLowerCase();
      }
    } catch (_) { /* fallback */ }
  }
  return fb.toLowerCase();
}

function normalizeStepRow(item) {
  if (!item || typeof item !== 'object') return null;
  const texto = String(item.texto || item.text || item.descricao || item.passo_texto || '').trim();
  const secao = String(item.secao || item.grupo || item.etapa || '').trim();
  if (!texto) return null;
  return { secao, passo: 0, texto };
}

function normalizeModoPreparo(value) {
  if (Array.isArray(value)) {
    const items = value.map(normalizeStepRow).filter(Boolean);
    return items.length ? JSON.stringify(items.map((s, i) => ({ ...s, passo: i + 1 }))) : '';
  }
  const str = String(value || '').trim();
  if (!str) return '';
  if (str.startsWith('[')) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) {
        const items = parsed.map(normalizeStepRow).filter(Boolean);
        return items.length ? JSON.stringify(items.map((s, i) => ({ ...s, passo: i + 1 }))) : str;
      }
    } catch (_) { /* texto legado */ }
  }
  return str; // compatibilidade com texto antigo
}

function pick(obj, keys) {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== '') return obj[k];
  }
  // allow empty-string values only when key exists and others don't? prefer first defined
  for (const k of keys) {
    if (Object.prototype.hasOwnProperty.call(obj, k) && obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return undefined;
}

function normalizeBlockIngredient(item) {
  if (!item || typeof item !== 'object') return null;
  const ingrediente = String(pick(item, ['ingrediente', 'Ingrediente', 'nome', 'Nome', 'item', 'Item']) || '').trim();
  const quantidade = String(pick(item, ['quantidade', 'Quantidade', 'qtd', 'Qtd']) || '').trim();
  const medida = String(pick(item, ['medida', 'Medida', 'unidade', 'Unidade']) || '').trim();
  if (!ingrediente && !quantidade && !medida) return null;
  if (!ingrediente) return null;
  return { ingrediente, quantidade, medida };
}

function normalizeBlocks(value) {
  if (!Array.isArray(value)) return null;
  const blocks = value.map((b) => {
    if (!b || typeof b !== 'object') return null;
    const nomeParte = String(pick(b, ['nomeParte', 'Nomeparte', 'NomeParte', 'nomeparte', 'etapa', 'Etapa', 'secao', 'Secao', 'nome', 'Nome', 'titulo', 'Titulo']) || '').trim();
    const ingRaw = pick(b, ['ingredientes', 'Ingredientes']) || b.ingredientes || b.Ingredientes;
    const ingredientes = Array.isArray(ingRaw) ? ingRaw.map(normalizeBlockIngredient).filter(Boolean) : [];
    const passosRaw = pick(b, ['passos', 'Passos']) || b.passos || b.Passos;
    const passosArr = Array.isArray(passosRaw) ? passosRaw : [];
    const passos = passosArr.map((p) => {
      if (typeof p === 'string') return p.trim();
      if (p && typeof p === 'object') return String(pick(p, ['texto', 'Texto', 'text', 'Text', 'descricao', 'Descricao']) || '').trim();
      return '';
    }).filter(Boolean);
    if (!nomeParte && ingredientes.length === 0 && passos.length === 0) return null;
    return { nomeParte: nomeParte || 'Geral', ingredientes, passos };
  }).filter(Boolean);
  return blocks.length ? blocks : null;
}

function parseBlocksFromStored(ingredientesExibicao, modoPreparo) {
  const ingRaw = String(ingredientesExibicao || '').trim();
  if (ingRaw.startsWith('[')) {
    try {
      const parsed = JSON.parse(ingRaw);
      if (Array.isArray(parsed) && parsed.length && parsed[0] && typeof parsed[0] === 'object') {
        const b = parsed[0];
        const hasBlocks = Array.isArray(b.ingredientes) || Array.isArray(b.Ingredientes) || Array.isArray(b.passos) || Array.isArray(b.Passos);
        if (hasBlocks) return normalizeBlocks(parsed);
      }
    } catch (_) { /* not blocks */ }
  }

  // Legacy: build from old ingredient rows + old step rows
  let ingRows = [];
  if (ingRaw.startsWith('[')) {
    try {
      const parsed = JSON.parse(ingRaw);
      if (Array.isArray(parsed)) {
        ingRows = parsed.map((i) => ({
          secao: String((i && (i.secao || i.Secao || i.grupo || i.Grupo)) || '').trim(),
          ingrediente: String((i && (i.ingrediente || i.Ingrediente || i.nome || i.Nome || i.item || i.Item)) || '').trim(),
          quantidade: String((i && (i.quantidade || i.Quantidade || i.qtd || i.Qtd)) || '').trim(),
          medida: String((i && (i.medida || i.Medida || i.unidade || i.Unidade)) || '').trim(),
        })).filter((i) => i.ingrediente);
      }
    } catch (_) { /* text */ }
  } else if (ingRaw) {
    // plain text legacy
    let secao = '';
    ingRaw.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean).forEach((line) => {
      const m = line.match(/^([^:]{2,40}):\s*(.*)$/);
      if (m && /[A-Za-zÀ-ÿ]/.test(m[1])) {
        const rest = m[2].trim();
        if (!rest || /^(massa|recheio|cobertura|calda|montagem|decora[cç][aã]o|base|farofa|molho|ganache|brigadeiro|glac[eê]|creme|preparo unico|preparo único)$/i.test(m[1].trim())) {
          secao = m[1].trim();
          if (rest) ingRows.push({ secao, ingrediente: rest.replace(/^[-*•]\s+/, ''), quantidade: '', medida: '' });
          return;
        }
      }
      ingRows.push({ secao, ingrediente: line.replace(/^[-*•]\s+/, ''), quantidade: '', medida: '' });
    });
  }

  let stepRows = [];
  const prepRaw = String(modoPreparo || '').trim();
  if (prepRaw.startsWith('[')) {
    try {
      const parsed = JSON.parse(prepRaw);
      if (Array.isArray(parsed)) {
        // Could be blocks or step rows
        if (parsed.length && parsed[0] && Array.isArray(parsed[0].passos)) {
          return normalizeBlocks(parsed);
        }
        stepRows = parsed.map((s) => ({
          secao: String((s && (s.secao || s.Secao || s.grupo || s.Grupo || s.etapa || s.Etapa || s.nomeParte || s.Nomeparte || s.NomeParte)) || '').trim(),
          texto: String((s && (s.texto || s.Texto || s.text || s.Text || s.descricao || s.Descricao)) || '').trim(),
        })).filter((s) => s.texto);
      }
    } catch (_) { /* text */ }
  } else if (prepRaw) {
    let lines = prepRaw.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.replace(/^\d+[\).\-\s]+/, '').trim()).filter(Boolean);
    if (lines.length <= 1) {
      const byNum = prepRaw.split(/(?=\d+[\).\-\s]+)/).map((l) => l.trim().replace(/^\d+[\).\-\s]+/, '').trim()).filter(Boolean);
      if (byNum.length > 1) lines = byNum;
    }
    stepRows = lines.map((t) => ({ secao: '', texto: t }));
  }

  if (ingRows.length === 0 && stepRows.length === 0) return null;

  const map = new Map();
  const order = [];
  const ensure = (name) => {
    const key = String(name || '').trim() || 'Preparo';
    const norm = key.toLowerCase();
    if (!map.has(norm)) {
      const b = { etapa: key, ingredientes: [], passos: [] };
      map.set(norm, b);
      order.push(b);
    }
    return map.get(norm);
  };

  ingRows.forEach((r) => {
    const b = ensure(r.secao || (stepRows.length || ingRows.some(x => x.secao) ? 'Ingredientes' : 'Preparo'));
    b.ingredientes.push({ ingrediente: r.ingrediente, quantidade: r.quantidade, medida: r.medida });
  });
  stepRows.forEach((s) => {
    const b = ensure(s.secao || (order.length === 1 ? order[0].nomeParte : 'Preparo'));
    b.passos.push(s.texto);
  });

  if (order.length === 1 && (!order[0].nomeParte || order[0].nomeParte === 'Ingredientes')) { order[0].nomeParte = 'Preparo'; }

  return order.length ? order : null;
}

function deriveBuscaFromBlocks(blocks, fallback) {
  const names = [];
  (blocks || []).forEach((b) => (b.ingredientes || []).forEach((i) => { if (i.ingrediente) names.push(i.ingrediente); }));
  if (names.length) return names.join(', ').toLowerCase();
  return String(fallback || '').trim().toLowerCase();
}

function normalizeRecipe(row) {
  // Accept direct blocks payload (from new frontend)
  let blocks = normalizeBlocks(row.blocos || row.etapas);
  if (!blocks) {
    blocks = parseBlocksFromStored(row.ingredientes_exibicao, row.modo_preparo);
  }

  const ingredientes_exibicao = blocks ? JSON.stringify(blocks) : normalizeIngredientesExibicao(row.ingredientes_exibicao);
  const modo_preparo = blocks ? '' : normalizeModoPreparo(row.modo_preparo);
  const ingredientes_busca = blocks
    ? deriveBuscaFromBlocks(blocks, row.ingredientes_busca)
    : deriveIngredientesBusca(ingredientes_exibicao, row.ingredientes_busca);

  return {
    titulo: String(row.titulo || '').trim(),
    categoria: String(row.categoria || '').trim(),
    rendimento: String(row.rendimento || '').trim(),
    ingredientes_busca,
    ingredientes_exibicao,
    modo_preparo,
    imagem_url: String(row.imagem_url || '').trim(),
    data_inclusao: String(row.data_inclusao || '').trim(),
  };
}

app.get('/api/categorias', (req, res) => {
  db.all(
    `SELECT DISTINCT categoria FROM receitas WHERE TRIM(categoria) <> '' ORDER BY categoria COLLATE NOCASE`,
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Erro ao buscar categorias.' });
      res.json(rows.map((r) => r.categoria));
    }
  );
});

app.get('/api/receitas', (req, res) => {
  const categoriaParam = String(req.query.categoria || req.query.categorias || '').trim();
  const categorias = categoriaParam
    ? categoriaParam.split(',').map((c) => c.trim()).filter(Boolean)
    : [];
  const categoriasNorm = categorias.map((c) => normalizeText(c)).filter((c) => c && c !== 'todos');
  const ingredientesParam = String(req.query.ingredientes || '').trim();
  const ingredientes = ingredientesParam
    ? ingredientesParam.split(',').map((i) => normalizeText(i)).filter(Boolean)
    : [];

  const params = [];
  let sql = 'SELECT * FROM receitas WHERE 1=1';

  if (categoriasNorm.length > 0) {
    const placeholders = categoriasNorm.map(() => 'LOWER(TRIM(?))').join(', ');
    sql += ` AND LOWER(TRIM(categoria)) IN (${placeholders})`;
    params.push(...categorias);
  }

  sql += ' ORDER BY COALESCE(data_inclusao, "") ASC, id ASC';

  db.all(sql, params, (err, rows) => {
    if (err) return res.status(500).json({ error: 'Erro ao buscar receitas.' });

    const filtered = rows.filter((row) => {
      if (ingredientes.length === 0) return true;
      const haystack = normalizeText(
        `${row.ingredientes_busca || ''} ${row.ingredientes_exibicao || ''} ${row.titulo || ''}`
      );
      return ingredientes.every((ing) => haystack.includes(ing));
    });

    res.json(filtered);
  });
});

app.get('/api/receitas/:id', (req, res) => {
  db.get('SELECT * FROM receitas WHERE id = ?', [req.params.id], (err, row) => {
    if (err) return res.status(500).json({ error: 'Erro ao buscar receita.' });
    if (!row) return res.status(404).json({ error: 'Receita não encontrada.' });
    res.json(row);
  });
});

app.post('/api/receitas', (req, res) => {
  const recipe = normalizeRecipe(req.body);
  if (!recipe.titulo || !recipe.categoria) {
    return res.status(400).json({ error: 'T��tulo e categoria sǜo obrigat��rios.' });
  }

  db.get(
    'SELECT id FROM receitas WHERE LOWER(TRIM(titulo)) = LOWER(TRIM(?)) LIMIT 1',
    [recipe.titulo],
    (err, existing) => {
      if (err) return res.status(500).json({ error: 'Erro ao validar receita.' });
      if (existing) {
        return res.status(409).json({ error: 'Jǭ existe uma receita com esse t��tulo.' });
      }

      const dataInclusao = new Date().toISOString();
      const sql = `
        INSERT INTO receitas (titulo, categoria, rendimento, ingredientes_busca, ingredientes_exibicao, modo_preparo, imagem_url, data_inclusao)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `;
      const values = [
        recipe.titulo,
        recipe.categoria,
        recipe.rendimento,
        recipe.ingredientes_busca,
        recipe.ingredientes_exibicao,
        recipe.modo_preparo,
        recipe.imagem_url,
        dataInclusao,
      ];

      db.run(sql, values, function (insertErr) {
        if (insertErr) return res.status(500).json({ error: 'Erro ao salvar receita.' });
        res.status(201).json({ id: this.lastID, ...recipe, data_inclusao: dataInclusao });
      });
    }
  );
});

app.put('/api/receitas/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inválido.' });

  const recipe = normalizeRecipe(req.body);
  if (!recipe.titulo || !recipe.categoria) {
    return res.status(400).json({ error: 'Título e categoria são obrigatórios.' });
  }

  db.get('SELECT id FROM receitas WHERE id = ?', [id], (err, existing) => {
    if (err) return res.status(500).json({ error: 'Erro ao buscar receita.' });
    if (!existing) return res.status(404).json({ error: 'Receita não encontrada.' });

    db.get(
      'SELECT id FROM receitas WHERE LOWER(TRIM(titulo)) = LOWER(TRIM(?)) AND id <> ? LIMIT 1',
      [recipe.titulo, id],
      (dupErr, dup) => {
        if (dupErr) return res.status(500).json({ error: 'Erro ao validar receita.' });
        if (dup) return res.status(409).json({ error: 'Já existe outra receita com esse título.' });

        const sql = `
          UPDATE receitas
          SET titulo = ?, categoria = ?, rendimento = ?, ingredientes_busca = ?, ingredientes_exibicao = ?, modo_preparo = ?, imagem_url = ?
          WHERE id = ?
        `;
        const values = [
          recipe.titulo,
          recipe.categoria,
          recipe.rendimento,
          recipe.ingredientes_busca,
          recipe.ingredientes_exibicao,
          recipe.modo_preparo,
          recipe.imagem_url,
          id,
        ];

        db.run(sql, values, function (updateErr) {
          if (updateErr) return res.status(500).json({ error: 'Erro ao atualizar receita.' });
          res.json({ id, ...recipe });
        });
      }
    );
  });
});

app.delete('/api/receitas/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inválido.' });

  db.run('DELETE FROM receitas WHERE id = ?', [id], function (err) {
    if (err) return res.status(500).json({ error: 'Erro ao excluir receita.' });
    if (this.changes === 0) return res.status(404).json({ error: 'Receita não encontrada.' });
    res.json({ success: true });
  });
});

app.post('/api/import', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Nenhum arquivo CSV enviado. Verifique o campo do formulário.' });
  }

  const filePath = req.file.path;
  const rows = [];

  const cleanup = () => {
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch (e) {
      console.error('Falha ao remover arquivo temporário:', e.message);
    }
  };

  try {
    await new Promise((resolve, reject) => {
      fs.createReadStream(filePath)
        .pipe(
          csv({
            separator: ';',
            mapHeaders: ({ header }) => String(header || '').trim().replace(/^\uFEFF/, '').toLowerCase(),
            mapValues: ({ value }) => (typeof value === 'string' ? value.trim() : value),
          })
        )
        .on('data', (row) => {
          console.log(row);
          rows.push(row);
        })
        .on('end', resolve)
        .on('error', reject);
    });

    let inserted = 0;
    let skippedDuplicate = 0;
    let skippedInvalid = 0;
    const totalLidas = rows.length;

    const recipes = rows.map((r) => {
      const raw = Object.assign({}, r);
      // Compatibilidade com modelo atual: partes_json (array de partes)
      if (raw.partes_json && !raw.ingredientes_exibicao) {
        try {
          const parsed = JSON.parse(String(raw.partes_json));
          if (Array.isArray(parsed)) {
            raw.blocos = parsed; // normalizeRecipe aceita blocos/etapas
          } else {
            raw.ingredientes_exibicao = String(raw.partes_json);
          }
        } catch (_) {
          raw.ingredientes_exibicao = String(raw.partes_json);
        }
      }
      return normalizeRecipe({
        titulo: raw.titulo,
        categoria: raw.categoria,
        rendimento: raw.rendimento,
        ingredientes_busca: raw.ingredientes_busca,
        ingredientes_exibicao: raw.ingredientes_exibicao,
        modo_preparo: raw.modo_preparo,
        imagem_url: raw.imagem_url,
        blocos: raw.blocos,
      });
    });

    await new Promise((resolve, reject) => {
      db.serialize(() => {
        const checkStmt = db.prepare('SELECT id FROM receitas WHERE LOWER(TRIM(titulo)) = LOWER(TRIM(?)) LIMIT 1');
        const insertStmt = db.prepare(`
          INSERT INTO receitas (titulo, categoria, rendimento, ingredientes_busca, ingredientes_exibicao, modo_preparo, imagem_url, data_inclusao)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `);

        const processNext = (index) => {
          if (index >= recipes.length) {
            checkStmt.finalize();
            insertStmt.finalize((e) => (e ? reject(e) : resolve()));
            return;
          }

          const recipe = recipes[index];

          if (!recipe.titulo || !recipe.categoria) {
            skippedInvalid++;
            console.log('[CSV ignorada - inválida]', recipe);
            processNext(index + 1);
            return;
          }

          checkStmt.get([recipe.titulo], (err, existing) => {
            if (err) {
              checkStmt.finalize();
              insertStmt.finalize();
              reject(err);
              return;
            }

            if (existing) {
              skippedDuplicate++;
              processNext(index + 1);
              return;
            }

            insertStmt.run(
              [
                recipe.titulo,
                recipe.categoria,
                recipe.rendimento,
                recipe.ingredientes_busca,
                recipe.ingredientes_exibicao,
                recipe.modo_preparo,
                recipe.imagem_url,
                new Date().toISOString(),
              ],
              (insertErr) => {
                if (insertErr) {
                  checkStmt.finalize();
                  insertStmt.finalize();
                  reject(insertErr);
                  return;
                }
                inserted++;
                processNext(index + 1);
              }
            );
          });
        };

        processNext(0);
      });
    });

    cleanup();
    return res.json({
      success: true,
      message: `Importação concluída: ${inserted} importada(s), ${skippedDuplicate} duplicada(s) ignorada(s), ${skippedInvalid} inválida(s) ignorada(s).`,
      total_lidas: totalLidas,
      inseridas: inserted,
      ignoradas_duplicadas: skippedDuplicate,
      ignoradas_invalidas: skippedInvalid,
    });
  } catch (err) {
    console.error('Erro na importação CSV:', err);
    console.error('Stack:', err && err.stack);
    cleanup();
        return res.status(500).json({ erro: err.message });
  }
});

// ===================== GALERIA (isolada) =====================
const GALERIA_UPLOADS_DIR = path.join(__dirname, 'public', 'uploads', 'galeria');
fs.mkdirSync(GALERIA_UPLOADS_DIR, { recursive: true });

const galeriaStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, GALERIA_UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(String(file.originalname || '')).toLowerCase() || '.jpg';
    const safe = Date.now() + '-' + Math.random().toString(36).slice(2, 8) + ext;
    cb(null, safe);
  },
});
const uploadGaleria = multer({ storage: galeriaStorage });

db.serialize(() => {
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

app.get('/api/galeria/submenus', (_req, res) => {
  db.all('SELECT id, nome, criado_em FROM galeria_submenus ORDER BY nome COLLATE NOCASE ASC', (err, rows) => {
    if (err) return res.status(500).json({ error: 'Erro ao listar submenus.' });
    res.json(rows || []);
  });
});

app.post('/api/galeria/submenus', (req, res) => {
  const nome = String((req.body && req.body.nome) || '').trim();
  if (!nome) return res.status(400).json({ error: 'Nome do submenu ? obrigat?rio.' });
  const criadoEm = new Date().toISOString();
  db.run('INSERT INTO galeria_submenus (nome, criado_em) VALUES (?, ?)', [nome, criadoEm], function (err) {
    if (err) {
      if (String(err.message || '').includes('UNIQUE')) return res.status(409).json({ error: 'J? existe um submenu com esse nome.' });
      return res.status(500).json({ error: 'Erro ao criar submenu.' });
    }
    res.status(201).json({ id: this.lastID, nome, criado_em: criadoEm });
  });
});

app.delete('/api/galeria/submenus/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inv?lido.' });
  db.run('DELETE FROM galeria_submenus WHERE id = ?', [id], function (err) {
    if (err) return res.status(500).json({ error: 'Erro ao excluir submenu.' });
    if (this.changes === 0) return res.status(404).json({ error: 'Submenu n?o encontrado.' });
    res.json({ success: true });
  });
});

app.get('/api/galeria/fotos', (_req, res) => {
  const sql = `
    SELECT f.id, f.titulo, f.submenu_id, f.descricao, f.imagem_url, f.criado_em,
           s.nome AS submenu_nome
    FROM galeria_fotos f
    LEFT JOIN galeria_submenus s ON s.id = f.submenu_id
    ORDER BY COALESCE(f.criado_em, '') DESC, f.id DESC
  `;
  db.all(sql, (err, rows) => {
    if (err) return res.status(500).json({ error: 'Erro ao listar fotos.' });
    res.json(rows || []);
  });
});

app.post('/api/galeria/fotos', uploadGaleria.single('imagem'), (req, res) => {
  const titulo = String((req.body && req.body.titulo) || '').trim();
  const descricao = String((req.body && req.body.descricao) || '').trim();
  const submenuIdRaw = String((req.body && req.body.submenu_id) || '').trim();
  const submenuId = submenuIdRaw ? Number(submenuIdRaw) : null;
  if (!titulo) {
    if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
    return res.status(400).json({ error: 'T?tulo da foto ? obrigat?rio.' });
  }
  if (!req.file) return res.status(400).json({ error: 'Imagem ? obrigat?ria.' });

  const imagemUrl = '/uploads/galeria/' + path.basename(req.file.filename);
  const criadoEm = new Date().toISOString();

  const insert = () => {
    db.run(
      'INSERT INTO galeria_fotos (titulo, submenu_id, descricao, imagem_url, criado_em) VALUES (?, ?, ?, ?, ?)',
      [titulo, Number.isInteger(submenuId) && submenuId > 0 ? submenuId : null, descricao, imagemUrl, criadoEm],
      function (err) {
        if (err) return res.status(500).json({ error: 'Erro ao salvar foto.' });
        res.status(201).json({ id: this.lastID, titulo, submenu_id: Number.isInteger(submenuId) && submenuId > 0 ? submenuId : null, descricao, imagem_url: imagemUrl, criado_em: criadoEm });
      }
    );
  };

  if (Number.isInteger(submenuId) && submenuId > 0) {
    db.get('SELECT id FROM galeria_submenus WHERE id = ?', [submenuId], (err, row) => {
      if (err) return res.status(500).json({ error: 'Erro ao validar submenu.' });
      if (!row) return res.status(400).json({ error: 'Submenu selecionado n?o existe.' });
      insert();
    });
  } else {
    insert();
  }
});

app.delete('/api/galeria/fotos/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inv?lido.' });
  db.get('SELECT id, imagem_url FROM galeria_fotos WHERE id = ?', [id], (err, row) => {
    if (err) return res.status(500).json({ error: 'Erro ao buscar foto.' });
    if (!row) return res.status(404).json({ error: 'Foto n?o encontrada.' });
    db.run('DELETE FROM galeria_fotos WHERE id = ?', [id], function (delErr) {
      if (delErr) return res.status(500).json({ error: 'Erro ao excluir foto.' });
      const img = String(row.imagem_url || '');
      if (img.startsWith('/uploads/galeria/')) {
        const abs = path.join(__dirname, img.replace(/^\//, '').replace(/\//g, path.sep));
        try { if (fs.existsSync(abs)) fs.unlinkSync(abs); } catch (_) {}
      }
      res.json({ success: true });
    });
  });
});

app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
});