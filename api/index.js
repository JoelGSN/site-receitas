let cachedApp = null;

module.exports = async (req, res) => {
  try {
    if (!cachedApp) {
      const { createApp } = require('../server');
      const instance = createApp();
      await instance.ready;
      cachedApp = instance.app;
    }
    return cachedApp(req, res);
  } catch (err) {
    console.error('[vercel] Erro ao inicializar aplicação:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({
      error: 'Falha ao inicializar servidor.',
      detail: err && err.message ? err.message : String(err),
    }));
  }
};
