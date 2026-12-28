const express = require('express');
const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');
const { createImageUpload, removeLocalUpload, fileToPersistableUrl, isSafeImageUrl } = require('../../lib/upload');

module.exports = function createReceitasRouter(db, { upload, rootDir = path.resolve(__dirname, '..', '..') }) {
  const router = express.Router();

  // Verificação condicional segura da coluna de imagem (preserva dados)
  db.all("PRAGMA table_info(receitas)", (pragmaErr, columns) => {
    if (pragmaErr) {
      console.error('Erro ao inspecionar tabela receitas:', pragmaErr.message);
      return;
    }
    const names = new Set((columns || []).map((c) => String(c.name || '').toLowerCase()));
    if (!names.has('imagem_url')) {
      db.run("ALTER TABLE receitas ADD COLUMN imagem_url TEXT DEFAULT ''", (alterErr) => {
        if (alterErr) console.error('Erro ao adicionar coluna imagem_url:', alterErr.message);
      });
    }
  });

  const RECEITAS_UPLOADS_DIR = path.join(rootDir, 'public', 'uploads', 'receitas');
  const multerImageMiddleware = createImageUpload({ destDir: RECEITAS_UPLOADS_DIR, maxSizeBytes: 5 * 1024 * 1024 })('imagem');

  function getBody(req) {
    const body = req && req.body && typeof req.body === 'object' ? { ...req.body } : {};
    // Garante leitura correta de campos texto vindos de multipart/form-data
    for (const key of Object.keys(body)) {
      const val = body[key];
      if (Array.isArray(val)) body[key] = val.length ? val[0] : '';
    }
    return body;
  }

  function safeJsonParse(value, fallback) {
    if (typeof value !== 'string') return value ?? fallback;
    const trimmed = value.trim();
    if (!trimmed) return fallback;
    try {
      return JSON.parse(trimmed);
    } catch (_) {
      return fallback;
    }
  }

  function resolveImagemUrl(req, currentImageUrl) {
    const body = getBody(req);
    const remover = String(body.remover_imagem || '').trim() === '1' || String(body.remover_imagem || '').toLowerCase() === 'true';
    if (req.file && req.file.filename) {
      return fileToPersistableUrl(req.file, '/uploads/receitas/');
    }
    if (remover) return '';
    const url = String(body.imagem_url || body.imagemUrl || '').trim();
    if (url) {
      if (!isSafeImageUrl(url)) {
        const err = new Error('URL de imagem inválida. Use http://, https:// ou /uploads/.');
        err.statusCode = 400;
        throw err;
      }
      return url;
    }
    return String(currentImageUrl || '').trim();
  }

  function parseRecipeBody(req) {
    const body = getBody(req);
    // Campos JSON podem vir stringificados no FormData; titulo/categoria permanecem texto simples
    const blocos = safeJsonParse(body.blocos, body.blocos);
    const etapas = safeJsonParse(body.etapas, body.etapas);
    const ingredientesExibicaoRaw = safeJsonParse(body.ingredientes_exibicao, body.ingredientes_exibicao);
    return {
      ...body,
      titulo: String(body.titulo ?? body.nome ?? '').trim(),
      categoria: String(body.categoria ?? '').trim(),
      rendimento: String(body.rendimento ?? '').trim(),
      ingredientes_busca: String(body.ingredientes_busca ?? '').trim(),
      ingredientes_exibicao: ingredientesExibicaoRaw,
      modo_preparo: typeof body.modo_preparo === 'string' ? body.modo_preparo : (body.modo_preparo ?? ''),
      imagem_url: String(body.imagem_url ?? body.imagemUrl ?? '').trim(),
      blocos,
      etapas,
    };
  }

  // Upload de imagem tratado por multerImageMiddleware (lib/upload.js)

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
    return str;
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
    return str;
  }

  function pick(obj, keys) {
    if (!obj || typeof obj !== 'object') return undefined;
    for (const k of keys) {
      if (obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== '') return obj[k];
    }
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
    let ingRaw = '';
    let parsedIng = null;
    if (Array.isArray(ingredientesExibicao)) {
      parsedIng = ingredientesExibicao;
      ingRaw = '[array]';
    } else {
      ingRaw = String(ingredientesExibicao || '').trim();
    }
    if (parsedIng || ingRaw.startsWith('[')) {
      try {
        const parsed = parsedIng || JSON.parse(ingRaw);
        if (Array.isArray(parsed) && parsed.length && parsed[0] && typeof parsed[0] === 'object') {
          const b = parsed[0];
          const hasBlocks = Array.isArray(b.ingredientes) || Array.isArray(b.Ingredientes) || Array.isArray(b.passos) || Array.isArray(b.Passos);
          if (hasBlocks) return normalizeBlocks(parsed);
        }
      } catch (_) { /* not blocks */ }
    }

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
    const prepIsArray = Array.isArray(modoPreparo);
    const prepRaw = prepIsArray ? '' : String(modoPreparo || '').trim();
    if (prepIsArray || prepRaw.startsWith('[')) {
      try {
        const parsed = prepIsArray ? modoPreparo : JSON.parse(prepRaw);
        if (Array.isArray(parsed)) {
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
        const b = { nomeParte: key, ingredientes: [], passos: [] };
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

  router.get('/categorias', (req, res) => {
    db.all(
      `SELECT DISTINCT categoria FROM receitas WHERE TRIM(categoria) <> '' ORDER BY categoria COLLATE NOCASE`,
      (err, rows) => {
        if (err) return res.status(500).json({ error: 'Erro ao buscar categorias.' });
        res.json(rows.map((r) => r.categoria));
      }
    );
  });

  router.get('/receitas', (req, res) => {
    const categoriaParam = String(req.query.categoria || req.query.categorias || '').trim();
    const categorias = categoriaParam ? categoriaParam.split(',').map((c) => c.trim()).filter(Boolean) : [];
    const categoriasNorm = categorias.map((c) => normalizeText(c)).filter((c) => c && c !== 'todos');
    const ingredientesParam = String(req.query.ingredientes || '').trim();
    const ingredientes = ingredientesParam ? ingredientesParam.split(',').map((i) => normalizeText(i)).filter(Boolean) : [];

    const params = [];
    let sql = 'SELECT * FROM receitas WHERE 1=1';
    if (categoriasNorm.length > 0) {
      const placeholders = categoriasNorm.map(() => 'LOWER(TRIM(?))').join(', ');
      sql += ` AND LOWER(TRIM(categoria)) IN (${placeholders})`;
      params.push(...categorias);
    }
    sql += " ORDER BY COALESCE(data_inclusao, '') ASC, id ASC";

    db.all(sql, params, (err, rows) => {
      if (err) return res.status(500).json({ error: 'Erro ao buscar receitas.' });
      const filtered = rows.filter((row) => {
        if (ingredientes.length === 0) return true;
        const haystack = normalizeText(`${row.ingredientes_busca || ''} ${row.ingredientes_exibicao || ''} ${row.titulo || ''}`);
        return ingredientes.every((ing) => haystack.includes(ing));
      });
      const limitParam = parseInt(req.query.limit, 10);
      const offsetParam = parseInt(req.query.offset, 10);
      if (Number.isInteger(limitParam) && limitParam > 0) {
        const start = Number.isInteger(offsetParam) && offsetParam >= 0 ? offsetParam : 0;
        return res.json(filtered.slice(start, start + Math.min(limitParam, 200)));
      }
      res.json(filtered);
    });
  });

  router.get('/receitas/:id', (req, res) => {
    db.get('SELECT * FROM receitas WHERE id = ?', [req.params.id], (err, row) => {
      if (err) return res.status(500).json({ error: 'Erro ao buscar receita.' });
      if (!row) return res.status(404).json({ error: 'Receita nao encontrada.' });
      res.json(row);
    });
  });

  router.post('/receitas', multerImageMiddleware, (req, res) => {
    const raw = parseRecipeBody(req);
    const recipe = normalizeRecipe(raw);
    try {
      recipe.imagem_url = resolveImagemUrl(req, '');
    } catch (imgErr) {
      if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
      return res.status(imgErr.statusCode || 400).json({ error: imgErr.message });
    }
    const titulo = String(recipe.titulo || raw.titulo || '').trim();
    const categoria = String(recipe.categoria || raw.categoria || '').trim();
    recipe.titulo = titulo;
    recipe.categoria = categoria;
    if (!titulo || !categoria) {
      console.warn('[receitas][POST] Campos obrigatórios ausentes', {
        contentType: req.headers['content-type'] || '',
        bodyKeys: Object.keys(req.body || {}),
        hasFile: Boolean(req.file),
        tituloRecebido: raw.titulo ?? req.body?.titulo,
        categoriaRecebida: raw.categoria ?? req.body?.categoria,
      });
      return res.status(400).json({ error: 'Título e categoria são obrigatórios.' });
    }
    db.get('SELECT id FROM receitas WHERE LOWER(TRIM(titulo)) = LOWER(TRIM(?)) LIMIT 1', [titulo], (err, existing) => {
      if (err) return res.status(500).json({ error: 'Erro ao validar receita.' });
      if (existing) return res.status(409).json({ error: 'Ja existe uma receita com esse titulo.' });
      const dataInclusao = new Date().toISOString();
      const sql = `INSERT INTO receitas (titulo, categoria, rendimento, ingredientes_busca, ingredientes_exibicao, modo_preparo, imagem_url, data_inclusao) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
      const values = [titulo, categoria, recipe.rendimento, recipe.ingredientes_busca, recipe.ingredientes_exibicao, recipe.modo_preparo, recipe.imagem_url, dataInclusao];
      db.run(sql, values, function (insertErr) {
        if (insertErr) return res.status(500).json({ error: 'Erro ao salvar receita.' });
        res.status(201).json({ id: this.lastID, ...recipe, titulo, categoria, data_inclusao: dataInclusao });
      });
    });
  });

  router.put('/receitas/:id', multerImageMiddleware, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalido.' });

    const body = getBody(req);
    const raw = parseRecipeBody(req);

    db.get('SELECT * FROM receitas WHERE id = ?', [id], (err, existing) => {
      if (err) return res.status(500).json({ error: 'Erro ao buscar receita.' });
      if (!existing) return res.status(404).json({ error: 'Receita nao encontrada.' });

      const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj || {}, key);
      const rawHas = (key) => hasOwn(raw, key) || hasOwn(body, key);

      const merged = {
        ...existing,
        titulo: rawHas('titulo') ? raw.titulo : existing.titulo,
        categoria: rawHas('categoria') ? raw.categoria : existing.categoria,
        rendimento: rawHas('rendimento') ? raw.rendimento : existing.rendimento,
        ingredientes_busca: rawHas('ingredientes_busca') ? raw.ingredientes_busca : existing.ingredientes_busca,
        ingredientes_exibicao: rawHas('ingredientes_exibicao') ? raw.ingredientes_exibicao : existing.ingredientes_exibicao,
        modo_preparo: rawHas('modo_preparo') ? raw.modo_preparo : existing.modo_preparo,
        imagem_url: rawHas('imagem_url') ? raw.imagem_url : existing.imagem_url,
      };

      // Preserva campos alternativos caso o front use nomes diferentes
      if (!rawHas('titulo') && hasOwn(raw, 'nome')) merged.titulo = raw.nome;
      if (!rawHas('modo_preparo') && (hasOwn(raw, 'preparo') || hasOwn(raw, 'descricao') || hasOwn(raw, 'conteudo'))) {
        merged.modo_preparo = raw.modo_preparo ?? raw.preparo ?? raw.descricao ?? raw.conteudo;
      }
      if (!rawHas('ingredientes_exibicao') && (hasOwn(raw, 'ingredientes') || hasOwn(raw, 'blocos') || hasOwn(raw, 'etapas'))) {
        merged.ingredientes_exibicao = raw.ingredientes_exibicao ?? raw.ingredientes ?? raw.blocos ?? raw.etapas;
      }
      if (!rawHas('categoria') && (hasOwn(raw, 'categoria_id') || hasOwn(raw, 'categoriaId'))) {
        merged.categoria = raw.categoria ?? raw.categoria_id ?? raw.categoriaId;
      }

      const recipe = normalizeRecipe(merged);
      const titulo = String((rawHas('titulo') || hasOwn(raw, 'nome') ? (recipe.titulo || raw.titulo || raw.nome || '') : (existing.titulo || ''))).trim();
      const categoria = String((rawHas('categoria') || hasOwn(raw, 'categoria_id') || hasOwn(raw, 'categoriaId') ? (recipe.categoria || raw.categoria || raw.categoria_id || raw.categoriaId || '') : (existing.categoria || ''))).trim();
      recipe.titulo = titulo;
      recipe.categoria = categoria;

      if (!titulo || !categoria) {
        console.warn('[receitas][PUT] Campos obrigatorios ausentes', {
          contentType: req.headers['content-type'] || '',
          bodyKeys: Object.keys(req.body || {}),
          hasFile: Boolean(req.file),
          id,
          tituloRecebido: raw.titulo ?? req.body?.titulo,
          categoriaRecebida: raw.categoria ?? req.body?.categoria,
        });
        return res.status(400).json({ error: 'Titulo e categoria sao obrigatorios.' });
      }

      try {
        recipe.imagem_url = resolveImagemUrl(req, existing.imagem_url);
      } catch (imgErr) {
        if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
        return res.status(imgErr.statusCode || 400).json({ error: imgErr.message });
      }

      db.get('SELECT id FROM receitas WHERE LOWER(TRIM(titulo)) = LOWER(TRIM(?)) AND id <> ? LIMIT 1', [titulo, id], (dupErr, dup) => {
        if (dupErr) return res.status(500).json({ error: 'Erro ao validar receita.' });
        if (dup) return res.status(409).json({ error: 'Ja existe outra receita com esse titulo.' });
        const sql = 'UPDATE receitas SET titulo = ?, categoria = ?, rendimento = ?, ingredientes_busca = ?, ingredientes_exibicao = ?, modo_preparo = ?, imagem_url = ? WHERE id = ?';
        const values = [titulo, categoria, recipe.rendimento, recipe.ingredientes_busca, recipe.ingredientes_exibicao, recipe.modo_preparo, recipe.imagem_url, id];
        db.run(sql, values, function (updateErr) {
          if (updateErr) return res.status(500).json({ error: 'Erro ao atualizar receita.' });
          if (existing.imagem_url && existing.imagem_url !== recipe.imagem_url) {
            removeLocalUpload(rootDir, existing.imagem_url, '/uploads/receitas/');
          }
          res.json({ id, ...existing, ...recipe, titulo, categoria, imagem_url: recipe.imagem_url });
        });
      });
    });
  });

  router.delete('/receitas/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalido.' });
    db.get('SELECT id, imagem_url FROM receitas WHERE id = ?', [id], (findErr, existing) => {
      if (findErr) return res.status(500).json({ error: 'Erro ao excluir receita.' });
      if (!existing) return res.status(404).json({ error: 'Receita nao encontrada.' });
      db.run('DELETE FROM receitas WHERE id = ?', [id], function (err) {
        if (err) return res.status(500).json({ error: 'Erro ao excluir receita.' });
        if (this.changes === 0) return res.status(404).json({ error: 'Receita nao encontrada.' });
        removeLocalUpload(rootDir, existing.imagem_url, '/uploads/receitas/');
        res.json({ success: true });
      });
    });
  });

  router.post('/import', upload.single('file'), async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'Nenhum arquivo CSV enviado. Verifique o campo do formulario.' });
    }
    const filePath = req.file.path;
    const rows = [];
    const cleanup = () => { try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch (e) { console.error('Falha ao remover arquivo temporario:', e.message); } };
    try {
      await new Promise((resolve, reject) => {
        fs.createReadStream(filePath)
          .pipe(csv({ separator: ';', mapHeaders: ({ header }) => String(header || '').trim().replace(/^\uFEFF/, '').toLowerCase(), mapValues: ({ value }) => (typeof value === 'string' ? value.trim() : value) }))
          .on('data', (row) => { rows.push(row); })
          .on('end', resolve)
          .on('error', reject);
      });

      let inserted = 0;
      let skippedDuplicate = 0;
      let skippedInvalid = 0;
      const totalLidas = rows.length;

      const recipes = rows.map((r) => {
        const raw = Object.assign({}, r);
        if (raw.partes_json && !raw.ingredientes_exibicao) {
          try { const parsed = JSON.parse(String(raw.partes_json)); if (Array.isArray(parsed)) { raw.blocos = parsed; } else { raw.ingredientes_exibicao = String(raw.partes_json); } } catch (_) { raw.ingredientes_exibicao = String(raw.partes_json); }
        }
        return normalizeRecipe({ titulo: raw.titulo, categoria: raw.categoria, rendimento: raw.rendimento, ingredientes_busca: raw.ingredientes_busca, ingredientes_exibicao: raw.ingredientes_exibicao, modo_preparo: raw.modo_preparo, imagem_url: raw.imagem_url, blocos: raw.blocos });
      });

      await new Promise((resolve, reject) => {
        db.serialize(() => {
          db.run('BEGIN TRANSACTION', (txErr) => {
            if (txErr) return reject(txErr);
            const checkStmt = db.prepare('SELECT id FROM receitas WHERE LOWER(TRIM(titulo)) = LOWER(TRIM(?)) LIMIT 1');
            const insertStmt = db.prepare(`INSERT INTO receitas (titulo, categoria, rendimento, ingredientes_busca, ingredientes_exibicao, modo_preparo, imagem_url, data_inclusao) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
            const rollbackAndReject = (err) => {
              checkStmt.finalize();
              insertStmt.finalize(() => {
                db.run('ROLLBACK', () => reject(err));
              });
            };
            const processNext = (index) => {
              if (index >= recipes.length) {
                checkStmt.finalize();
                insertStmt.finalize((e) => {
                  if (e) return db.run('ROLLBACK', () => reject(e));
                  db.run('COMMIT', (cErr) => (cErr ? reject(cErr) : resolve()));
                });
                return;
              }
              const recipe = recipes[index];
              if (!recipe.titulo || !recipe.categoria) { skippedInvalid++; processNext(index + 1); return; }
              checkStmt.get([recipe.titulo], (err, existing) => {
                if (err) return rollbackAndReject(err);
                if (existing) { skippedDuplicate++; processNext(index + 1); return; }
                insertStmt.run([recipe.titulo, recipe.categoria, recipe.rendimento, recipe.ingredientes_busca, recipe.ingredientes_exibicao, recipe.modo_preparo, recipe.imagem_url, new Date().toISOString()], (insertErr) => {
                  if (insertErr) return rollbackAndReject(insertErr);
                  inserted++; processNext(index + 1);
                });
              });
            };
            processNext(0);
          });
        });
      });

      cleanup();
      return res.json({ success: true, message: `Importacao concluida: ${inserted} importada(s), ${skippedDuplicate} duplicada(s) ignorada(s), ${skippedInvalid} invalida(s) ignorada(s).`, total_lidas: totalLidas, inseridas: inserted, ignoradas_duplicadas: skippedDuplicate, ignoradas_invalidas: skippedInvalid });
    } catch (err) {
      console.error('Erro na importacao CSV:', err);
      cleanup();
      return res.status(500).json({ erro: err.message });
    }
  });

  return router;
};




