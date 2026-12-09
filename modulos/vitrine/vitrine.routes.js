const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');

module.exports = function createVitrineRouter(db, { rootDir, requireAuth }) {
  const router = express.Router();
  const authWrite = typeof requireAuth === 'function' ? requireAuth : (_req, _res, next) => next();

  const GALERIA_UPLOADS_DIR = path.join(rootDir, 'public', 'uploads', 'galeria');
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

  function dbAll(sql, params) {
    return new Promise((resolve, reject) => {
      db.all(sql, params || [], (err, rows) => err ? reject(err) : resolve(rows || []));
    });
  }
  function dbGet(sql, params) {
    return new Promise((resolve, reject) => {
      db.get(sql, params || [], (err, row) => err ? reject(err) : resolve(row));
    });
  }
  function dbRun(sql, params) {
    return new Promise((resolve, reject) => {
      db.run(sql, params || [], function (err) { err ? reject(err) : resolve(this); });
    });
  }

  let ensureVisivelPromise = null;
  function ensureVisivelColumn() {
    if (ensureVisivelPromise) return ensureVisivelPromise;
    ensureVisivelPromise = (async () => {
      const cols = await dbAll("PRAGMA table_info(galeria_submenus)");
      const hasVisivel = (cols || []).some((c) => String(c && c.name || '').toLowerCase() === 'visivel');
      if (!hasVisivel) {
        await dbRun('ALTER TABLE galeria_submenus ADD COLUMN visivel INTEGER NOT NULL DEFAULT 1');
      }
      await dbRun('UPDATE galeria_submenus SET visivel = 1 WHERE visivel IS NULL');

      const hasDescricao = (cols || []).some((c) => String(c && c.name || '').toLowerCase() === 'descricao');
      if (!hasDescricao) {
        await dbRun("ALTER TABLE galeria_submenus ADD COLUMN descricao TEXT NOT NULL DEFAULT ''");
      }
      await dbRun("UPDATE galeria_submenus SET descricao = '' WHERE descricao IS NULL");

      const fotoCols = await dbAll("PRAGMA table_info(galeria_fotos)");
      const hasFocoY = (fotoCols || []).some((c) => String(c && c.name || '').toLowerCase() === 'foco_y');
      if (!hasFocoY) {
        await dbRun("ALTER TABLE galeria_fotos ADD COLUMN foco_y TEXT NOT NULL DEFAULT 'center'");
      }
      await dbRun("UPDATE galeria_fotos SET foco_y = 'center' WHERE foco_y IS NULL OR TRIM(foco_y) = ''");
    })().catch((err) => {
      ensureVisivelPromise = null;
      throw err;
    });
    return ensureVisivelPromise;
  }

  function normalizeFocoY(value, fallback) {
    const v = String(value == null ? '' : value).trim().toLowerCase();
    if (v === 'top' || v === 'center' || v === 'bottom') return v;
    return fallback;
  }

  function normalizeVisivel(value, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    if (value === true || value === 1 || value === '1' || String(value).toLowerCase() === 'true') return 1;
    if (value === false || value === 0 || value === '0' || String(value).toLowerCase() === 'false') return 0;
    return fallback;
  }

  async function handleUpdateVisibilidade(req, res) {
    try {
      await ensureVisivelColumn();
      const id = parseInt(req.params.id, 10);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inv\u00e1lido.' });
      const visivel = normalizeVisivel(req.body && req.body.visivel, null);
      if (visivel === null) return res.status(400).json({ error: 'Informe a visibilidade (0 ou 1).' });
      const result = await dbRun('UPDATE galeria_submenus SET visivel = ? WHERE id = ?', [visivel, id]);
      if (result.changes === 0) return res.status(404).json({ error: 'Categoria n\u00e3o encontrada' });
      return res.status(200).json({ id, visivel, message: 'Visibilidade atualizada' });
    } catch (err) {
      console.error('Erro ao atualizar visibilidade da categoria:', err);
      return res.status(500).json({ error: err.message || 'Erro ao atualizar visibilidade da categoria.' });
    }
  }

  router.get('/submenus', async (req, res) => {
    try {
      await ensureVisivelColumn();
      const isAuth = !!(req.user && req.user.username);
      const sql = isAuth
        ? 'SELECT id, nome, criado_em, visivel, descricao FROM galeria_submenus ORDER BY nome COLLATE NOCASE ASC'
        : 'SELECT id, nome, criado_em, visivel, descricao FROM galeria_submenus WHERE visivel = 1 ORDER BY nome COLLATE NOCASE ASC';
      const rows = await dbAll(sql);
      res.json((rows || []).map((r) => ({
        id: r.id,
        nome: r.nome,
        criado_em: r.criado_em,
        visivel: Number(r.visivel) === 0 ? 0 : 1,
        descricao: r.descricao == null ? '' : String(r.descricao),
      })));
    } catch (err) {
      return res.status(500).json({ error: 'Erro ao listar categorias.' });
    }
  });

  router.post('/submenus', authWrite, async (req, res) => {
    try {
      await ensureVisivelColumn();
      const nome = String((req.body && req.body.nome) || '').trim();
      if (!nome) return res.status(400).json({ error: 'Nome da categoria \u00e9 obrigat\u00f3rio.' });
      const visivel = normalizeVisivel(req.body && req.body.visivel, 1);
      const descricao = String((req.body && req.body.descricao) || '').trim();
      const criadoEm = new Date().toISOString();
      const result = await dbRun('INSERT INTO galeria_submenus (nome, criado_em, visivel, descricao) VALUES (?, ?, ?, ?)', [nome, criadoEm, visivel, descricao]);
      res.status(201).json({ id: result.lastID, nome, criado_em: criadoEm, visivel, descricao });
    } catch (err) {
      if (String(err && err.message || '').includes('UNIQUE')) return res.status(409).json({ error: 'J\u00e1 existe uma categoria com esse nome.' });
      return res.status(500).json({ error: 'Erro ao criar categoria.' });
    }
  });

  router.put('/submenus/:id', authWrite, async (req, res) => {
    try {
      await ensureVisivelColumn();
      const id = parseInt(req.params.id, 10);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inv\u00e1lido.' });
      const nome = String((req.body && req.body.nome) || '').trim();
      if (!nome) return res.status(400).json({ error: 'Nome da categoria \u00e9 obrigat\u00f3rio.' });
      const descricao = String((req.body && req.body.descricao) || '').trim();
      const visivelRaw = req.body && Object.prototype.hasOwnProperty.call(req.body, 'visivel') ? req.body.visivel : null;
      const visivel = visivelRaw === null ? null : normalizeVisivel(visivelRaw, null);
      if (visivelRaw !== null && visivel === null) return res.status(400).json({ error: 'Informe a visibilidade (0 ou 1).' });

      const existing = await dbGet('SELECT id, visivel FROM galeria_submenus WHERE id = ?', [id]);
      if (!existing) return res.status(404).json({ error: 'Categoria n\u00e3o encontrada.' });
      const nextVisivel = visivel === null ? (Number(existing.visivel) === 0 ? 0 : 1) : visivel;
      await dbRun('UPDATE galeria_submenus SET nome = ?, descricao = ?, visivel = ? WHERE id = ?', [nome, descricao, nextVisivel, id]);
      return res.status(200).json({ id, nome, descricao, visivel: nextVisivel, message: 'Categoria atualizada' });
    } catch (err) {
      if (String(err && err.message || '').includes('UNIQUE')) return res.status(409).json({ error: 'J\u00e1 existe uma categoria com esse nome.' });
      console.error('Erro ao atualizar categoria:', err);
      return res.status(500).json({ error: err.message || 'Erro ao atualizar categoria.' });
    }
  });

  router.patch('/submenus/:id/visibilidade', authWrite, handleUpdateVisibilidade);
  router.put('/submenus/:id/visibilidade', authWrite, handleUpdateVisibilidade);

  router.delete('/submenus/:id', authWrite, async (req, res) => {
    try {
      await ensureVisivelColumn();
      const id = parseInt(req.params.id, 10);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inv\u00e1lido.' });
      await dbRun('UPDATE galeria_fotos SET submenu_id = NULL WHERE submenu_id = ?', [id]);
      const result = await dbRun('DELETE FROM galeria_submenus WHERE id = ?', [id]);
      if (result.changes === 0) return res.status(404).json({ error: 'Categoria n\u00e3o encontrada.' });
      return res.json({ success: true });
    } catch (err) {
      console.error('Erro ao excluir categoria:', err);
      return res.status(500).json({ error: err.message || 'Erro ao excluir categoria.' });
    }
  });

  router.get('/fotos', async (req, res) => {
    try {
      await ensureVisivelColumn();
      const isAuth = !!(req.user && req.user.username);
      const where = isAuth ? '' : 'WHERE (s.id IS NULL OR COALESCE(s.visivel, 1) = 1)';
      const sql = `
        SELECT f.id, f.titulo, f.submenu_id, f.descricao, f.imagem_url, f.criado_em, f.foco_y,
               s.nome AS submenu_nome,
               COALESCE(s.visivel, 1) AS submenu_visivel
        FROM galeria_fotos f
        LEFT JOIN galeria_submenus s ON s.id = f.submenu_id
        ${where}
        ORDER BY COALESCE(f.criado_em, '') DESC, f.id DESC
      `;
      const rows = await dbAll(sql);
      res.json((rows || []).map((r) => ({
        id: r.id,
        titulo: r.titulo,
        submenu_id: r.submenu_id,
        descricao: r.descricao,
        imagem_url: r.imagem_url,
        criado_em: r.criado_em,
        foco_y: normalizeFocoY(r.foco_y, 'center'),
        submenu_nome: r.submenu_nome,
        submenu_visivel: Number(r.submenu_visivel) === 0 ? 0 : 1,
      })));
    } catch (err) {
      return res.status(500).json({ error: 'Erro ao listar fotos.' });
    }
  });

  router.post('/fotos', authWrite, uploadGaleria.single('imagem'), async (req, res) => {
    try {
      await ensureVisivelColumn();
      const titulo = String((req.body && req.body.titulo) || '').trim();
      const descricao = String((req.body && req.body.descricao) || '').trim();
      const focoY = normalizeFocoY(req.body && req.body.foco_y, 'center');
      const submenuIdRaw = String((req.body && req.body.submenu_id) || '').trim();
      const submenuId = submenuIdRaw ? Number(submenuIdRaw) : null;
      if (!titulo) {
        if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
        return res.status(400).json({ error: 'T\u00edtulo da foto \u00e9 obrigat\u00f3rio.' });
      }
      if (!req.file) return res.status(400).json({ error: 'Imagem \u00e9 obrigat\u00f3ria.' });

      const imagemUrl = '/uploads/galeria/' + path.basename(req.file.filename);
      const criadoEm = new Date().toISOString();

      if (Number.isInteger(submenuId) && submenuId > 0) {
        const row = await dbGet('SELECT id FROM galeria_submenus WHERE id = ?', [submenuId]);
        if (!row) return res.status(400).json({ error: 'Categoria selecionada n\u00e3o existe.' });
      }

      const result = await dbRun(
        'INSERT INTO galeria_fotos (titulo, submenu_id, descricao, imagem_url, criado_em, foco_y) VALUES (?, ?, ?, ?, ?, ?)',
        [titulo, Number.isInteger(submenuId) && submenuId > 0 ? submenuId : null, descricao, imagemUrl, criadoEm, focoY]
      );
      res.status(201).json({ id: result.lastID, titulo, submenu_id: Number.isInteger(submenuId) && submenuId > 0 ? submenuId : null, descricao, imagem_url: imagemUrl, criado_em: criadoEm, foco_y: focoY });
    } catch (err) {
      if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
      return res.status(500).json({ error: 'Erro ao salvar foto.' });
    }
  });

  router.put('/fotos/:id', authWrite, uploadGaleria.single('imagem'), async (req, res) => {
    try {
      await ensureVisivelColumn();
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
        return res.status(400).json({ error: 'ID inv\u00e1lido.' });
      }

      const titulo = String((req.body && req.body.titulo) || '').trim();
      const descricao = String((req.body && req.body.descricao) || '').trim();
      const focoY = normalizeFocoY(req.body && req.body.foco_y, 'center');
      const submenuIdRaw = String((req.body && req.body.submenu_id) || '').trim();
      const submenuId = submenuIdRaw ? Number(submenuIdRaw) : null;

      if (!titulo) {
        if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
        return res.status(400).json({ error: 'T\u00edtulo da foto \u00e9 obrigat\u00f3rio.' });
      }

      const row = await dbGet('SELECT id, titulo, submenu_id, descricao, imagem_url, criado_em, foco_y FROM galeria_fotos WHERE id = ?', [id]);
      if (!row) {
        if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
        return res.status(404).json({ error: 'Foto n\u00e3o encontrada.' });
      }

      let validSubmenuId = null;
      if (Number.isInteger(submenuId) && submenuId > 0) {
        const subRow = await dbGet('SELECT id FROM galeria_submenus WHERE id = ?', [submenuId]);
        if (!subRow) {
          if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
          return res.status(400).json({ error: 'Categoria selecionada n\u00e3o existe.' });
        }
        validSubmenuId = submenuId;
      }

      const newImagemUrl = req.file ? ('/uploads/galeria/' + path.basename(req.file.filename)) : String(row.imagem_url || '');
      await dbRun(
        'UPDATE galeria_fotos SET titulo = ?, submenu_id = ?, descricao = ?, imagem_url = ?, foco_y = ? WHERE id = ?',
        [titulo, validSubmenuId, descricao, newImagemUrl, focoY, id]
      );

      if (req.file && row.imagem_url && row.imagem_url !== newImagemUrl) {
        const oldImg = String(row.imagem_url || '');
        if (oldImg.startsWith('/uploads/galeria/')) {
          const absOld = path.join(rootDir, 'public', oldImg.replace(/^\//, '').replace(/\//g, path.sep));
          try { if (fs.existsSync(absOld)) fs.unlinkSync(absOld); } catch (_) {}
        }
      }

      res.status(200).json({ success: true });
    } catch (err) {
      if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
      return res.status(500).json({ error: 'Erro ao atualizar foto.' });
    }
  });

  router.delete('/fotos/:id', authWrite, async (req, res) => {
    try {
      await ensureVisivelColumn();
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inv\u00e1lido.' });
      const row = await dbGet('SELECT id, imagem_url FROM galeria_fotos WHERE id = ?', [id]);
      if (!row) return res.status(404).json({ error: 'Foto n\u00e3o encontrada.' });
      await dbRun('DELETE FROM galeria_fotos WHERE id = ?', [id]);
      const img = String(row.imagem_url || '');
      if (img.startsWith('/uploads/galeria/')) {
        const abs = path.join(rootDir, 'public', img.replace(/^\//, '').replace(/\//g, path.sep));
        try { if (fs.existsSync(abs)) fs.unlinkSync(abs); } catch (_) {}
      }
      res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: 'Erro ao excluir foto.' });
    }
  });

  return router;
};
