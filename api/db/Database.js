import pg from "pg";

// Encapsule le pool de connexions PostgreSQL.
// Le reste du code ne manipule jamais "pg" directement : il passe par
// query() et transaction(). Changer de SGBD ne toucherait que cette classe.
export default class Database {
  #pool; // champ privé : inaccessible hors de la classe (encapsulation)

  constructor(connectionString, { ssl = false } = {}) {
    if (!connectionString) {
      throw new Error("DATABASE_URL n'est pas défini");
    }
    this.#pool = new pg.Pool({
      connectionString,
      ssl: ssl ? { rejectUnauthorized: false } : false,
      max: 5,
    });
  }

  // Exécute une requête préparée : les valeurs sont envoyées séparément
  // du texte SQL ($1, $2...), ce qui empêche l'injection SQL.
  async query(text, params = []) {
    const result = await this.#pool.query(text, params);
    return result.rows;
  }

  // Exécute plusieurs requêtes dans une transaction.
  // callback reçoit un objet { query } lié à la même connexion.
  // COMMIT si tout réussit, ROLLBACK si une erreur est levée.
  async transaction(callback) {
    const client = await this.#pool.connect();
    try {
      await client.query("BEGIN");
      const tx = {
        query: async (text, params = []) => (await client.query(text, params)).rows,
      };
      const result = await callback(tx);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async close() {
    await this.#pool.end();
  }
}
