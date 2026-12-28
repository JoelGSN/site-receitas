const path = require('path');

function createNodeSqliteCompat(dbPath) {
  const { DatabaseSync } = require('node:sqlite');
  const nativeDb = new DatabaseSync(dbPath);

  function normalizeArgs(params, cb) {
    if (typeof params === 'function') {
      return { args: [], callback: params };
    }
    return {
      args: Array.isArray(params) ? params : (params !== undefined ? [params] : []),
      callback: typeof cb === 'function' ? cb : null,
    };
  }

  return {
    get(sql, params, cb) {
      const { args, callback } = normalizeArgs(params, cb);
      try {
        const stmt = nativeDb.prepare(sql);
        const row = stmt.get(...args);
        if (callback) callback(null, row);
      } catch (err) {
        if (callback) callback(err);
      }
    },
    all(sql, params, cb) {
      const { args, callback } = normalizeArgs(params, cb);
      try {
        const stmt = nativeDb.prepare(sql);
        const rows = stmt.all(...args);
        if (callback) callback(null, rows);
      } catch (err) {
        if (callback) callback(err);
      }
    },
    run(sql, params, cb) {
      const { args, callback } = normalizeArgs(params, cb);
      try {
        const stmt = nativeDb.prepare(sql);
        const info = stmt.run(...args);
        const ctx = {
          lastID: info && info.lastInsertRowid !== undefined ? Number(info.lastInsertRowid) : 0,
          changes: info && info.changes !== undefined ? Number(info.changes) : 0,
        };
        if (callback) callback.call(ctx, null);
      } catch (err) {
        if (callback) callback.call({ lastID: 0, changes: 0 }, err);
      }
    },
    prepare(sql) {
      const stmt = nativeDb.prepare(sql);
      return {
        get(params, cb) {
          const { args, callback } = normalizeArgs(params, cb);
          try {
            const row = stmt.get(...args);
            if (callback) callback(null, row);
          } catch (err) {
            if (callback) callback(err);
          }
        },
        run(params, cb) {
          const { args, callback } = normalizeArgs(params, cb);
          try {
            const info = stmt.run(...args);
            const ctx = {
              lastID: info && info.lastInsertRowid !== undefined ? Number(info.lastInsertRowid) : 0,
              changes: info && info.changes !== undefined ? Number(info.changes) : 0,
            };
            if (callback) callback.call(ctx, null);
          } catch (err) {
            if (callback) callback.call({ lastID: 0, changes: 0 }, err);
          }
        },
        finalize(cb) {
          if (typeof cb === 'function') cb(null);
        },
      };
    },
    serialize(fn) {
      if (typeof fn === 'function') fn();
    },
    close(cb) {
      try {
        nativeDb.close();
        if (typeof cb === 'function') cb(null);
      } catch (err) {
        if (typeof cb === 'function') cb(err);
      }
    },
  };
}

function createLibsqlCompat(url, authToken) {
  const { createClient } = require('@libsql/client');
  const client = createClient({
    url,
    authToken: authToken || undefined,
  });

  function normalizeArgs(params, cb) {
    if (typeof params === 'function') {
      return { args: [], callback: params };
    }
    return {
      args: Array.isArray(params) ? params : (params !== undefined ? [params] : []),
      callback: typeof cb === 'function' ? cb : null,
    };
  }

  return {
    get(sql, params, cb) {
      const { args, callback } = normalizeArgs(params, cb);
      client.execute({ sql, args })
        .then((res) => {
          const row = res.rows && res.rows.length ? { ...res.rows[0] } : undefined;
          if (callback) callback(null, row);
        })
        .catch((err) => {
          if (callback) callback(err);
        });
    },
    all(sql, params, cb) {
      const { args, callback } = normalizeArgs(params, cb);
      client.execute({ sql, args })
        .then((res) => {
          const rows = (res.rows || []).map((r) => ({ ...r }));
          if (callback) callback(null, rows);
        })
        .catch((err) => {
          if (callback) callback(err);
        });
    },
    run(sql, params, cb) {
      const { args, callback } = normalizeArgs(params, cb);
      client.execute({ sql, args })
        .then((res) => {
          const ctx = {
            lastID: res && res.lastInsertRowid !== undefined && res.lastInsertRowid !== null ? Number(res.lastInsertRowid) : 0,
            changes: res && res.rowsAffected !== undefined ? Number(res.rowsAffected) : 0,
          };
          if (callback) callback.call(ctx, null);
        })
        .catch((err) => {
          if (callback) callback.call({ lastID: 0, changes: 0 }, err);
        });
    },
    serialize(fn) {
      if (typeof fn === 'function') fn();
    },
    close(cb) {
      try {
        if (typeof client.close === 'function') client.close();
        if (typeof cb === 'function') cb(null);
      } catch (err) {
        if (typeof cb === 'function') cb(err);
      }
    },
  };
}

function openDatabase(dbPath, options = {}) {
  const tursoUrl = String(process.env.TURSO_DATABASE_URL || '').replace(/\s+/g, '').trim();
  const tursoToken = String(process.env.TURSO_AUTH_TOKEN || '').replace(/\s+/g, '').trim();
  if (options.useTurso && tursoUrl) {
    console.log('Banco de dados vinculado (Turso/libSQL):', tursoUrl);
    return createLibsqlCompat(tursoUrl, tursoToken);
  }

  const resolved = path.resolve(dbPath);
  try {
    const sqlite3 = require('sqlite3').verbose();
    return new sqlite3.Database(resolved, (err) => {
      if (err) {
        console.error('Erro ao abrir o banco de dados:', resolved, err.message);
      } else {
        console.log('Banco de dados vinculado (sqlite3):', resolved);
      }
    });
  } catch (err) {
    console.warn('[db] sqlite3 indisponível, usando fallback node:sqlite:', err && err.message ? err.message : err);
    const compat = createNodeSqliteCompat(resolved);
    console.log('Banco de dados vinculado (node:sqlite):', resolved);
    return compat;
  }
}

function dbGet(db, sql, params) {
  return new Promise((resolve, reject) => {
    db.get(sql, params || [], (err, row) => (err ? reject(err) : resolve(row)));
  });
}

function dbAll(db, sql, params) {
  return new Promise((resolve, reject) => {
    db.all(sql, params || [], (err, rows) => (err ? reject(err) : resolve(rows || [])));
  });
}

function dbRun(db, sql, params) {
  return new Promise((resolve, reject) => {
    db.run(sql, params || [], function (err) {
      if (err) return reject(err);
      return resolve(this);
    });
  });
}

async function initSchema(db) {
  await dbRun(db, `
    CREATE TABLE IF NOT EXISTS receitas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      titulo TEXT NOT NULL,
      categoria TEXT NOT NULL,
      rendimento TEXT DEFAULT '',
      ingredientes_busca TEXT DEFAULT '',
      ingredientes_exibicao TEXT DEFAULT '',
      modo_preparo TEXT DEFAULT '',
      imagem_url TEXT DEFAULT '',
      data_inclusao TEXT
    )
  `);

  const receitaCols = await dbAll(db, 'PRAGMA table_info(receitas)');
  const receitaColNames = new Set((receitaCols || []).map((c) => String(c.name || '').toLowerCase()));
  if (!receitaColNames.has('rendimento')) {
    await dbRun(db, "ALTER TABLE receitas ADD COLUMN rendimento TEXT DEFAULT ''");
  }
  if (!receitaColNames.has('imagem_url')) {
    await dbRun(db, "ALTER TABLE receitas ADD COLUMN imagem_url TEXT DEFAULT ''");
  }
  if (!receitaColNames.has('data_inclusao')) {
    await dbRun(db, 'ALTER TABLE receitas ADD COLUMN data_inclusao TEXT');
  }

  await dbRun(
    db,
    `UPDATE receitas
     SET data_inclusao = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-' || ((SELECT MAX(id) FROM receitas) - id) || ' seconds')
     WHERE data_inclusao IS NULL OR TRIM(data_inclusao) = ''`
  );

  await dbRun(db, `
    CREATE TABLE IF NOT EXISTS galeria_submenus (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT UNIQUE NOT NULL,
      criado_em TEXT,
      visivel INTEGER NOT NULL DEFAULT 1,
      descricao TEXT NOT NULL DEFAULT ''
    )
  `);

  await dbRun(db, `
    CREATE TABLE IF NOT EXISTS galeria_fotos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      titulo TEXT NOT NULL,
      submenu_id INTEGER,
      descricao TEXT,
      imagem_url TEXT NOT NULL,
      criado_em TEXT,
      foco_y TEXT NOT NULL DEFAULT 'center'
    )
  `);

  await dbRun(db, `
    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      nome TEXT,
      criado_em DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

module.exports = {
  openDatabase,
  dbGet,
  dbAll,
  dbRun,
  initSchema,
};
