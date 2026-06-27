'use strict';

const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./xp.db');

// ── Schema & migration ────────────────────────────────────────────────────────
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      userId   TEXT PRIMARY KEY,
      username TEXT NOT NULL DEFAULT '',
      xp       INTEGER NOT NULL DEFAULT 0,
      level    INTEGER NOT NULL DEFAULT 1
    )
  `);

  // Migration : ajoute la colonne username si elle n'existe pas encore
  // (compatibilité avec les bases de données existantes)
  db.run(`ALTER TABLE users ADD COLUMN username TEXT NOT NULL DEFAULT ''`, (err) => {
    if (err && !err.message.includes('duplicate column name')) {
      console.error('[DB] Erreur de migration :', err.message);
    }
  });
});

// ── Wrappers Promise ──────────────────────────────────────────────────────────
const run = (sql, p = []) => new Promise((res, rej) =>
  db.run(sql, p, (err) => (err ? rej(err) : res()))
);
const get = (sql, p = []) => new Promise((res, rej) =>
  db.get(sql, p, (err, row) => (err ? rej(err) : res(row ?? null)))
);
const all = (sql, p = []) => new Promise((res, rej) =>
  db.all(sql, p, (err, rows) => (err ? rej(err) : res(rows)))
);

// ── Exports ───────────────────────────────────────────────────────────────────

/** Crée un utilisateur s'il n'existe pas encore */
function createUser(userId, username) {
  return run(
    'INSERT OR IGNORE INTO users (userId, username) VALUES (?, ?)',
    [userId, username]
  );
}

/** Récupère un utilisateur par son ID */
function getUser(userId) {
  return get('SELECT * FROM users WHERE userId = ?', [userId]);
}

/** Met à jour l'XP, le niveau et le pseudo */
function updateUser(userId, xp, level, username) {
  return run(
    'UPDATE users SET xp = ?, level = ?, username = ? WHERE userId = ?',
    [xp, level, username, userId]
  );
}

/**
 * Renvoie les N meilleurs joueurs classés par XP décroissant.
 * @param {number} limit
 */
function getLeaderboard(limit = 10) {
  return all(
    'SELECT userId, username, xp, level FROM users ORDER BY xp DESC LIMIT ?',
    [limit]
  );
}

/**
 * Renvoie les données d'un utilisateur + son rang global (#1 = premier).
 * @param {string} userId
 */
function getUserWithRank(userId) {
  return get(
    `SELECT
       u.userId, u.username, u.xp, u.level,
       (SELECT COUNT(*) FROM users u2 WHERE u2.xp > u.xp) + 1 AS rank
     FROM users u
     WHERE u.userId = ?`,
    [userId]
  );
}

module.exports = { createUser, getUser, updateUser, getLeaderboard, getUserWithRank };
