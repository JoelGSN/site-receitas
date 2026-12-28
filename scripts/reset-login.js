const path = require('path');
const { openDatabase, dbGet, dbRun } = require('../lib/db');

const dbPath = path.resolve(__dirname, '..', 'database', 'receitas.db');

async function main() {
  const db = openDatabase(dbPath);
  try {
    const row = await dbGet(db, 'SELECT COUNT(*) AS total FROM usuarios');
    const total = Number((row && row.total) || 0);
    await dbRun(db, 'DELETE FROM usuarios');
    console.log(`Acesso redefinido (${total} usuário(s) removido(s)).`);
    console.log('Abra /login.html no navegador para cadastrar seu novo usuário e senha.');
  } finally {
    await new Promise((resolve) => db.close(() => resolve()));
  }
}

main().catch((err) => {
  console.error('Erro ao redefinir login:', err && err.message ? err.message : err);
  process.exit(1);
});
