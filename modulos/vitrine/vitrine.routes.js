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

  router.get('/submenus', (_req, res) => {
    db.all('SELECT id, nome, criado_em FROM galeria_submenus ORDER BY nome COLLATE NOCASE ASC', (err, rows) => {
      if (err) return res.status(500).json({ error: 'Erro ao listar submenus.' });
      res.json(rows || []);
    });
  });

  router.post('/submenus', authWrite, (req, res) => {
    const nome = String((req.body && req.body.nome) || '').trim();
    if (!nome) return res.status(400).json({ error: 'Nome do submenu e obrigatorio.' });
    const criadoEm = new Date().toISOString();
    db.run('INSERT INTO galeria_submenus (nome, criado_em) VALUES (?, ?)', [nome, criadoEm], function (err) {
      if (err) {
        if (String(err.message || '').includes('UNIQUE')) return res.status(409).json({ error: 'Ja existe um submenu com esse nome.' });
        return res.status(500).json({ error: 'Erro ao criar submenu.' });
      }
      res.status(201).json({ id: this.lastID, nome, criado_em: criadoEm });
    });
  });

  router.delete('/submenus/:id', authWrite, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalido.' });
    db.run('DELETE FROM galeria_submenus WHERE id = ?', [id], function (err) {
      if (err) return res.status(500).json({ error: 'Erro ao excluir submenu.' });
      if (this.changes === 0) return res.status(404).json({ error: 'Submenu nao encontrado.' });
      res.json({ success: true });
    });
  });

  router.get('/fotos', (_req, res) => {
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

  router.post('/fotos', authWrite, uploadGaleria.single('imagem'), (req, res) => {
    const titulo = String((req.body && req.body.titulo) || '').trim();
    const descricao = String((req.body && req.body.descricao) || '').trim();
    const submenuIdRaw = String((req.body && req.body.submenu_id) || '').trim();
    const submenuId = submenuIdRaw ? Number(submenuIdRaw) : null;
    if (!titulo) {
      if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
      return res.status(400).json({ error: 'Titulo da foto e obrigatorio.' });
    }
    if (!req.file) return res.status(400).json({ error: 'Imagem e obrigatoria.' });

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
        if (!row) return res.status(400).json({ error: 'Submenu selecionado nao existe.' });
        insert();
      });
    } else {
      insert();
    }
  });

  router.put('/fotos/:id', authWrite, uploadGaleria.single('imagem'), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
      return res.status(400).json({ error: 'ID invalido.' });
    }

    const titulo = String((req.body && req.body.titulo) || '').trim();
    const descricao = String((req.body && req.body.descricao) || '').trim();
    const submenuIdRaw = String((req.body && req.body.submenu_id) || '').trim();
    const submenuId = submenuIdRaw ? Number(submenuIdRaw) : null;

    if (!titulo) {
      if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
      return res.status(400).json({ error: 'Titulo da foto e obrigatorio.' });
    }

    db.get('SELECT id, titulo, submenu_id, descricao, imagem_url, criado_em FROM galeria_fotos WHERE id = ?', [id], (err, row) => {
      if (err) {
        if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
        return res.status(500).json({ error: 'Erro ao buscar foto.' });
      }
      if (!row) {
        if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
        return res.status(404).json({ error: 'Foto nao encontrada.' });
      }

      const updateRow = (validSubmenuId) => {
        const newImagemUrl = req.file ? ('/uploads/galeria/' + path.basename(req.file.filename)) : String(row.imagem_url || '');
        db.run(
          'UPDATE galeria_fotos SET titulo = ?, submenu_id = ?, descricao = ?, imagem_url = ? WHERE id = ?',
          [titulo, validSubmenuId, descricao, newImagemUrl, id],
          function (upErr) {
            if (upErr) {
              if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
              return res.status(500).json({ error: 'Erro ao atualizar foto.' });
            }

            if (req.file && row.imagem_url && row.imagem_url !== newImagemUrl) {
              const oldImg = String(row.imagem_url || '');
              if (oldImg.startsWith('/uploads/galeria/')) {
                const absOld = path.join(rootDir, 'public', oldImg.replace(/^\//, '').replace(/\//g, path.sep));
                try { if (fs.existsSync(absOld)) fs.unlinkSync(absOld); } catch (_) {}
              }
            }

            res.status(200).json({ success: true });
          }
        );
      };

      if (Number.isInteger(submenuId) && submenuId > 0) {
        db.get('SELECT id FROM galeria_submenus WHERE id = ?', [submenuId], (subErr, subRow) => {
          if (subErr) {
            if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
            return res.status(500).json({ error: 'Erro ao validar submenu.' });
          }
          if (!subRow) {
            if (req.file && req.file.path) { try { fs.unlinkSync(req.file.path); } catch (_) {} }
            return res.status(400).json({ error: 'Submenu selecionado nao existe.' });
          }
          updateRow(submenuId);
        });
      } else {
        updateRow(null);
      }
    });
  });

  router.delete('/fotos/:id', authWrite, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalido.' });
    db.get('SELECT id, imagem_url FROM galeria_fotos WHERE id = ?', [id], (err, row) => {
      if (err) return res.status(500).json({ error: 'Erro ao buscar foto.' });
      if (!row) return res.status(404).json({ error: 'Foto nao encontrada.' });
      db.run('DELETE FROM galeria_fotos WHERE id = ?', [id], function (delErr) {
        if (delErr) return res.status(500).json({ error: 'Erro ao excluir foto.' });
        const img = String(row.imagem_url || '');
        if (img.startsWith('/uploads/galeria/')) {
          const abs = path.join(rootDir, 'public', img.replace(/^\//, '').replace(/\//g, path.sep));
          try { if (fs.existsSync(abs)) fs.unlinkSync(abs); } catch (_) {}
        }
        res.json({ success: true });
      });
    });
  });

  return router;
};

