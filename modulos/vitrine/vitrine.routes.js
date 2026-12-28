const express = require('express');
const path = require('path');
const fs = require('fs');
const { dbAll, dbGet, dbRun } = require('../../lib/db');
const { createRateLimiter, getClientIp } = require('../../lib/rateLimit');
const { createImageUpload, removeLocalUpload, fileToPersistableUrl } = require('../../lib/upload');

module.exports = function createVitrineRouter(db, { rootDir, requireAuth, disableRateLimit = false }) {
  // Rate limit em memória por IP para pedido WhatsApp (máx. 8 req / 5 min)
  const pedidoLimiter = createRateLimiter({ limit: 8, windowMs: 5 * 60 * 1000 });
  const router = express.Router();
  const authWrite = typeof requireAuth === 'function' ? requireAuth : (_req, _res, next) => next();

  const GALERIA_UPLOADS_DIR = path.join(rootDir, 'public', 'uploads', 'galeria');
  const uploadGaleriaMiddleware = createImageUpload({ destDir: GALERIA_UPLOADS_DIR, maxSizeBytes: 5 * 1024 * 1024 })('imagem');

  let ensureVisivelPromise = null;
  function ensureVisivelColumn() {
    if (ensureVisivelPromise) return ensureVisivelPromise;
    ensureVisivelPromise = (async () => {
      const cols = await dbAll(db, "PRAGMA table_info(galeria_submenus)");
      const hasVisivel = (cols || []).some((c) => String(c && c.name || '').toLowerCase() === 'visivel');
      if (!hasVisivel) {
        await dbRun(db, 'ALTER TABLE galeria_submenus ADD COLUMN visivel INTEGER NOT NULL DEFAULT 1');
      }
      await dbRun(db, 'UPDATE galeria_submenus SET visivel = 1 WHERE visivel IS NULL');

      const hasDescricao = (cols || []).some((c) => String(c && c.name || '').toLowerCase() === 'descricao');
      if (!hasDescricao) {
        await dbRun(db, "ALTER TABLE galeria_submenus ADD COLUMN descricao TEXT NOT NULL DEFAULT ''");
      }
      await dbRun(db, "UPDATE galeria_submenus SET descricao = '' WHERE descricao IS NULL");

      const fotoCols = await dbAll(db, "PRAGMA table_info(galeria_fotos)");
      const hasFocoY = (fotoCols || []).some((c) => String(c && c.name || '').toLowerCase() === 'foco_y');
      if (!hasFocoY) {
        await dbRun(db, "ALTER TABLE galeria_fotos ADD COLUMN foco_y TEXT NOT NULL DEFAULT 'center'");
      }
      await dbRun(db, "UPDATE galeria_fotos SET foco_y = 'center' WHERE foco_y IS NULL OR TRIM(foco_y) = ''");

      await dbRun(db, `
        CREATE TABLE IF NOT EXISTS vitrine_config (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          whatsapp_numero TEXT NOT NULL DEFAULT '',
          mensagem_padrao TEXT NOT NULL DEFAULT 'Olá! Vim pela vitrine do site e gostaria de falar sobre estes itens:',
          ntfy_topic TEXT NOT NULL DEFAULT '',
          atualizado_em TEXT
        )
      `);
      const cfgCols = await dbAll(db, "PRAGMA table_info(vitrine_config)");
      if (!(cfgCols || []).some((c) => String(c && c.name || '').toLowerCase() === 'ntfy_topic')) {
        await dbRun(db, "ALTER TABLE vitrine_config ADD COLUMN ntfy_topic TEXT NOT NULL DEFAULT ''");
      }
      await dbRun(db, `
        CREATE TABLE IF NOT EXISTS vitrine_pedidos (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          cliente_nome TEXT NOT NULL DEFAULT '',
          cliente_contato TEXT NOT NULL DEFAULT '',
          observacao TEXT NOT NULL DEFAULT '',
          itens_json TEXT NOT NULL DEFAULT '[]',
          mensagem TEXT NOT NULL DEFAULT '',
          criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
        )
      `);
      const pedCols = await dbAll(db, "PRAGMA table_info(vitrine_pedidos)");
      if (!(pedCols || []).some((c) => String(c && c.name || '').toLowerCase() === 'cliente_contato')) {
        await dbRun(db, "ALTER TABLE vitrine_pedidos ADD COLUMN cliente_contato TEXT NOT NULL DEFAULT ''");
      }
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
      const result = await dbRun(db, 'UPDATE galeria_submenus SET visivel = ? WHERE id = ?', [visivel, id]);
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
      const rows = await dbAll(db, sql);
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
      const result = await dbRun(db, 'INSERT INTO galeria_submenus (nome, criado_em, visivel, descricao) VALUES (?, ?, ?, ?)', [nome, criadoEm, visivel, descricao]);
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

      const existing = await dbGet(db, 'SELECT id, visivel FROM galeria_submenus WHERE id = ?', [id]);
      if (!existing) return res.status(404).json({ error: 'Categoria n\u00e3o encontrada.' });
      const nextVisivel = visivel === null ? (Number(existing.visivel) === 0 ? 0 : 1) : visivel;
      await dbRun(db, 'UPDATE galeria_submenus SET nome = ?, descricao = ?, visivel = ? WHERE id = ?', [nome, descricao, nextVisivel, id]);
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
      await dbRun(db, 'UPDATE galeria_fotos SET submenu_id = NULL WHERE submenu_id = ?', [id]);
      const result = await dbRun(db, 'DELETE FROM galeria_submenus WHERE id = ?', [id]);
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
      const limitParam = parseInt(req.query.limit, 10);
      const offsetParam = parseInt(req.query.offset, 10);
      const hasPagination = Number.isInteger(limitParam) && limitParam > 0;
      const limitClause = hasPagination ? ' LIMIT ? OFFSET ?' : '';
      const params = hasPagination ? [Math.min(limitParam, 200), Number.isInteger(offsetParam) && offsetParam >= 0 ? offsetParam : 0] : [];
      const sql = `
        SELECT f.id, f.titulo, f.submenu_id, f.descricao, f.imagem_url, f.criado_em, f.foco_y,
               s.nome AS submenu_nome,
               COALESCE(s.visivel, 1) AS submenu_visivel
        FROM galeria_fotos f
        LEFT JOIN galeria_submenus s ON s.id = f.submenu_id
        ${where}
        ORDER BY COALESCE(f.criado_em, '') DESC, f.id DESC
        ${limitClause}
      `;
      const rows = await dbAll(db, sql, params);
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

  router.post('/fotos', authWrite, uploadGaleriaMiddleware, async (req, res) => {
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

      const imagemUrl = fileToPersistableUrl(req.file, '/uploads/galeria/');
      const criadoEm = new Date().toISOString();

      if (Number.isInteger(submenuId) && submenuId > 0) {
        const row = await dbGet(db, 'SELECT id FROM galeria_submenus WHERE id = ?', [submenuId]);
        if (!row) return res.status(400).json({ error: 'Categoria selecionada n\u00e3o existe.' });
      }

      const result = await dbRun(
        db,
        'INSERT INTO galeria_fotos (titulo, submenu_id, descricao, imagem_url, criado_em, foco_y) VALUES (?, ?, ?, ?, ?, ?)',
        [titulo, Number.isInteger(submenuId) && submenuId > 0 ? submenuId : null, descricao, imagemUrl, criadoEm, focoY]
      );
      res.status(201).json({ id: result.lastID, titulo, submenu_id: Number.isInteger(submenuId) && submenuId > 0 ? submenuId : null, descricao, imagem_url: imagemUrl, criado_em: criadoEm, foco_y: focoY });
    } catch (err) {
      if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
      return res.status(500).json({ error: 'Erro ao salvar foto.' });
    }
  });

  router.put('/fotos/:id', authWrite, uploadGaleriaMiddleware, async (req, res) => {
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

      const row = await dbGet(db, 'SELECT id, titulo, submenu_id, descricao, imagem_url, criado_em, foco_y FROM galeria_fotos WHERE id = ?', [id]);
      if (!row) {
        if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
        return res.status(404).json({ error: 'Foto n\u00e3o encontrada.' });
      }

      let validSubmenuId = null;
      if (Number.isInteger(submenuId) && submenuId > 0) {
        const subRow = await dbGet(db, 'SELECT id FROM galeria_submenus WHERE id = ?', [submenuId]);
        if (!subRow) {
          if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
          return res.status(400).json({ error: 'Categoria selecionada n\u00e3o existe.' });
        }
        validSubmenuId = submenuId;
      }

      const newImagemUrl = req.file ? fileToPersistableUrl(req.file, '/uploads/galeria/') : String(row.imagem_url || '');
      await dbRun(
        db,
        'UPDATE galeria_fotos SET titulo = ?, submenu_id = ?, descricao = ?, imagem_url = ?, foco_y = ? WHERE id = ?',
        [titulo, validSubmenuId, descricao, newImagemUrl, focoY, id]
      );

      if (req.file && row.imagem_url && row.imagem_url !== newImagemUrl) {
        removeLocalUpload(rootDir, row.imagem_url, '/uploads/galeria/');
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
      const row = await dbGet(db, 'SELECT id, imagem_url FROM galeria_fotos WHERE id = ?', [id]);
      if (!row) return res.status(404).json({ error: 'Foto n\u00e3o encontrada.' });
      await dbRun(db, 'DELETE FROM galeria_fotos WHERE id = ?', [id]);
      removeLocalUpload(rootDir, row.imagem_url, '/uploads/galeria/');
      res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: 'Erro ao excluir foto.' });
    }
  });

  function sanitizePedidoText(value, maxLen) {
    const raw = String(value == null ? '' : value);
    // Remove quebras de linha e caracteres de controle (mant\u00E9m espa\u00E7os comuns)
    const cleaned = raw.replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim();
    return cleaned.slice(0, maxLen);
  }

  const DEFAULT_WHATSAPP_MSG = 'Olá! Vim pela vitrine do site e gostaria de falar sobre estes itens:';

  async function getWhatsappConfig() {
    await ensureVisivelColumn();
    const row = await dbGet(db, 'SELECT whatsapp_numero, mensagem_padrao, ntfy_topic, atualizado_em FROM vitrine_config WHERE id = 1');
    const jaConfiguradoNoBanco = Boolean(row && row.atualizado_em);
    const rawNumero = jaConfiguradoNoBanco
      ? (row.whatsapp_numero || '')
      : (row && row.whatsapp_numero) || process.env.WHATSAPP_PEDIDOS || '';
    const phoneDigits = String(rawNumero).replace(/\D/g, '');
    const mensagemPadrao = String((row && row.mensagem_padrao) || DEFAULT_WHATSAPP_MSG).trim() || DEFAULT_WHATSAPP_MSG;
    const ntfyTopic = String((row && row.ntfy_topic) || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    return {
      phoneDigits,
      mensagemPadrao,
      ntfyTopic,
      configured: phoneDigits.length >= 10,
      directUrl: phoneDigits.length >= 10
        ? ('https://wa.me/' + phoneDigits + '?text=' + encodeURIComponent(mensagemPadrao))
        : '',
    };
  }

  router.get('/config-whatsapp', async (req, res) => {
    try {
      const cfg = await getWhatsappConfig();
      const isAuth = !!(req.user && req.user.username);
      return res.json({
        configured: cfg.configured,
        mensagemPadrao: cfg.mensagemPadrao,
        directUrl: cfg.directUrl,
        ...(isAuth ? { whatsappNumero: cfg.phoneDigits, ntfyTopic: cfg.ntfyTopic } : {}),
      });
    } catch (err) {
      return res.status(500).json({ error: 'Erro ao carregar configuração do WhatsApp.' });
    }
  });

  router.put('/config-whatsapp', authWrite, async (req, res) => {
    try {
      await ensureVisivelColumn();
      const phoneDigits = String((req.body && req.body.whatsappNumero) || '').replace(/\D/g, '').slice(0, 20);
      if (phoneDigits.length > 0 && phoneDigits.length < 10) {
        return res.status(400).json({ error: 'Informe um número de WhatsApp válido com DDD (mínimo 10 dígitos) ou deixe em branco para manter seu número oculto.' });
      }
      const mensagemPadrao = sanitizePedidoText(req.body && req.body.mensagemPadrao, 300) || DEFAULT_WHATSAPP_MSG;
      const ntfyTopic = String((req.body && req.body.ntfyTopic) || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
      await dbRun(
        db,
        `INSERT INTO vitrine_config (id, whatsapp_numero, mensagem_padrao, ntfy_topic, atualizado_em)
         VALUES (1, ?, ?, ?, datetime('now', 'localtime'))
         ON CONFLICT(id) DO UPDATE SET
           whatsapp_numero = excluded.whatsapp_numero,
           mensagem_padrao = excluded.mensagem_padrao,
           ntfy_topic = excluded.ntfy_topic,
           atualizado_em = excluded.atualizado_em`,
        [phoneDigits, mensagemPadrao, ntfyTopic]
      );
      const cfg = await getWhatsappConfig();
      return res.json({
        ok: true,
        configured: cfg.configured,
        whatsappNumero: cfg.phoneDigits,
        mensagemPadrao: cfg.mensagemPadrao,
        ntfyTopic: cfg.ntfyTopic,
        directUrl: cfg.directUrl,
      });
    } catch (err) {
      return res.status(500).json({ error: 'Erro ao salvar configuração do WhatsApp.' });
    }
  });

  router.get('/pedidos-salvos', authWrite, async (_req, res) => {
    try {
      await ensureVisivelColumn();
      const rows = await dbAll(
        db,
        'SELECT id, cliente_nome, cliente_contato, observacao, itens_json, mensagem, criado_em FROM vitrine_pedidos ORDER BY id DESC LIMIT 200'
      );
      const pedidos = (rows || []).map((r) => {
        let itens = [];
        try { itens = JSON.parse(r.itens_json || '[]'); } catch (_) { itens = []; }
        return {
          id: r.id,
          cliente_nome: r.cliente_nome || '',
          cliente_contato: r.cliente_contato || '',
          observacao: r.observacao || '',
          itens: Array.isArray(itens) ? itens : [],
          mensagem: r.mensagem || '',
          criado_em: r.criado_em || '',
        };
      });
      return res.json({ pedidos });
    } catch (err) {
      return res.status(500).json({ error: 'Erro ao listar mensagens salvas.' });
    }
  });

  router.delete('/pedidos-salvos/:id', authWrite, async (req, res) => {
    try {
      await ensureVisivelColumn();
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inválido.' });
      await dbRun(db, 'DELETE FROM vitrine_pedidos WHERE id = ?', [id]);
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: 'Erro ao excluir mensagem salva.' });
    }
  });

  router.post('/pedido-whatsapp', async (req, res) => {
    try {
      if (!disableRateLimit) {
        const rl = pedidoLimiter.check(getClientIp(req));
        if (!rl.allowed) {
          return res.status(429).json({ error: 'Muitas tentativas em pouco tempo. Aguarde alguns minutos antes de tentar novamente.' });
        }
      }

      // Honeypot anti-bot
      const website = String((req.body && req.body.website) || '').trim();
      if (website !== '') {
        return res.status(400).json({ error: 'Requisi\u00E7\u00E3o inv\u00E1lida.' });
      }

      const rawItemIds = req.body && req.body.itemIds;
      if (!Array.isArray(rawItemIds) || rawItemIds.length === 0) {
        return res.status(400).json({ error: 'Selecione ao menos um item para enviar o pedido.' });
      }
      const itemIds = [];
      const seen = new Set();
      for (const v of rawItemIds) {
        const n = Number(v);
        if (Number.isInteger(n) && n > 0 && !seen.has(n)) {
          seen.add(n);
          itemIds.push(n);
          if (itemIds.length >= 20) break;
        }
      }
      if (itemIds.length === 0) {
        return res.status(400).json({ error: 'Nenhum item v\u00E1lido foi selecionado.' });
      }

      const clienteNome = sanitizePedidoText(req.body && req.body.clienteNome, 80);
      const clienteContato = sanitizePedidoText(req.body && req.body.clienteContato, 40);
      const observacao = sanitizePedidoText(req.body && req.body.observacao, 300);

      if (clienteNome.length < 2) {
        return res.status(400).json({ error: 'Informe seu nome para enviar o pedido.' });
      }
      const contatoDigitos = clienteContato.replace(/\D/g, '');
      if (contatoDigitos.length < 8) {
        return res.status(400).json({ error: 'Informe um telefone/WhatsApp válido para contato (com DDD).' });
      }
      if (observacao.length < 2) {
        return res.status(400).json({ error: 'Informe as observações do pedido.' });
      }

      await ensureVisivelColumn();
      const placeholders = itemIds.map(() => '?').join(',');
      const sql = `
        SELECT f.id, f.titulo
        FROM galeria_fotos f
        LEFT JOIN galeria_submenus s ON s.id = f.submenu_id
        WHERE f.id IN (${placeholders}) AND (s.id IS NULL OR COALESCE(s.visivel, 1) = 1)
        ORDER BY COALESCE(f.criado_em, '') DESC, f.id DESC
      `;
      const rows = await dbAll(db, sql, itemIds);
      const validRows = Array.isArray(rows) ? rows : [];
      if (validRows.length === 0) {
        return res.status(400).json({ error: 'Nenhum item v\u00E1lido foi encontrado para o pedido.' });
      }

      const cfg = await getWhatsappConfig();
      const nomes = validRows.map((r) => sanitizePedidoText(r.titulo || 'Item', 120)).filter(Boolean);
      const linhas = [];
      linhas.push(cfg.mensagemPadrao);
      linhas.push('');
      nomes.forEach((nome) => { linhas.push('• ' + nome); });
      linhas.push('');
      linhas.push('Solicitante: ' + clienteNome);
      linhas.push('Telefone: ' + clienteContato);
      linhas.push('Observações: ' + observacao);
      const mensagem = linhas.join('\n');

      if (cfg.ntfyTopic) {
        fetch('https://ntfy.sh/' + encodeURIComponent(cfg.ntfyTopic), {
          method: 'POST',
          headers: {
            Title: 'Novo Pedido na Vitrine',
            Priority: 'high',
          },
          body: mensagem,
          signal: AbortSignal.timeout(4000),
        }).catch(() => {});
      }

      const criadoEm = new Date().toISOString();
      const info = await dbRun(
        db,
        'INSERT INTO vitrine_pedidos (cliente_nome, cliente_contato, observacao, itens_json, mensagem, criado_em) VALUES (?, ?, ?, ?, ?, ?)',
        [clienteNome, clienteContato, observacao, JSON.stringify(nomes), mensagem, criadoEm]
      );
      return res.status(200).json({
        ok: true,
        mode: 'saved',
        notified: Boolean(cfg.ntfyTopic),
        id: info && info.lastID ? info.lastID : null,
        itens: nomes,
        message: 'Pedido enviado com sucesso! Em breve entraremos em contato.',
      });
    } catch (err) {
      console.error('Erro ao gerar link de pedido WhatsApp:', err);
      return res.status(500).json({ error: 'Erro ao preparar o pedido para WhatsApp.' });
    }
  });

  return router;
};
