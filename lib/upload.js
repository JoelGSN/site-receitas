const fs = require('fs');
const os = require('os');
const path = require('path');
const multer = require('multer');

const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif']);

function createImageUpload({ destDir, maxSizeBytes = 5 * 1024 * 1024 } = {}) {
  let effectiveDir = destDir;
  if (process.env.VERCEL === '1') {
    effectiveDir = path.join(os.tmpdir(), 'site-receitas-uploads', path.basename(String(destDir || 'images')));
  }
  try {
    fs.mkdirSync(effectiveDir, { recursive: true });
  } catch (err) {
    effectiveDir = path.join(os.tmpdir(), 'site-receitas-uploads', path.basename(String(destDir || 'images')));
    fs.mkdirSync(effectiveDir, { recursive: true });
  }

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, effectiveDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(String(file.originalname || '')).toLowerCase() || '.jpg';
      const safeExt = ALLOWED_IMAGE_EXTENSIONS.has(ext) ? ext : '.jpg';
      const name = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${safeExt}`;
      cb(null, name);
    },
  });

  const uploader = multer({
    storage,
    limits: { fileSize: maxSizeBytes },
    fileFilter: (_req, file, cb) => {
      const mime = String(file.mimetype || '').toLowerCase();
      const ext = path.extname(String(file.originalname || '')).toLowerCase();
      const ok = mime.startsWith('image/') && (!ext || ALLOWED_IMAGE_EXTENSIONS.has(ext));
      cb(ok ? null : new Error('Arquivo de imagem inválido. Envie JPG, PNG, GIF, WEBP ou AVIF.'), ok);
    },
  });

  return function imageUploadMiddleware(fieldName = 'imagem') {
    const single = uploader.single(fieldName);
    return (req, res, next) => {
      single(req, res, (err) => {
        if (!err) return next();
        if (err.code === 'LIMIT_FILE_SIZE') {
          const mb = Math.round(maxSizeBytes / (1024 * 1024));
          return res.status(400).json({ error: `Imagem muito grande (máx. ${mb} MB).` });
        }
        return res.status(400).json({ error: err.message || 'Erro no upload da imagem.' });
      });
    };
  };
}

function removeLocalUpload(rootDir, urlPath, expectedPrefix) {
  const raw = String(urlPath || '').trim();
  if (!raw || !raw.startsWith(expectedPrefix)) return false;
  const rel = raw.replace(/^\/+/, '');
  const publicDir = path.resolve(rootDir, 'public');
  const abs = path.resolve(publicDir, rel);
  if (!abs.startsWith(publicDir + path.sep)) return false;
  try {
    if (fs.existsSync(abs)) {
      fs.unlinkSync(abs);
      return true;
    }
  } catch (_) {
    // ignore cleanup error
  }
  return false;
}

function fileToPersistableUrl(file, localPrefix) {
  if (!file) return '';
  if (process.env.VERCEL === '1' && file.path) {
    try {
      const buf = fs.readFileSync(file.path);
      const mime = String(file.mimetype || '').startsWith('image/') ? file.mimetype : 'image/jpeg';
      try { fs.unlinkSync(file.path); } catch (_) {}
      return `data:${mime};base64,${buf.toString('base64')}`;
    } catch (_) {
      // fallback para caminho local
    }
  }
  return `${localPrefix}${path.basename(file.filename)}`;
}

function isSafeImageUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return true;
  if (raw.startsWith('/uploads/')) return !raw.includes('..');
  if (/^data:image\/(png|jpe?g|gif|webp|avif);base64,[A-Za-z0-9+/=]+$/i.test(raw)) return true;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch (_) {
    return false;
  }
}

module.exports = {
  createImageUpload,
  removeLocalUpload,
  fileToPersistableUrl,
  isSafeImageUrl,
};
