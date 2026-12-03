// Accès aux données des messages de contact (couche "repository").
// Une méthode = une requête SQL. Aucune règle métier ici.
export default class MessageRepository {
  constructor(db) {
    this.db = db; // injection de dépendance : la base est fournie de l'extérieur
  }

  async findAllSubjects() {
    return this.db.query("SELECT id, label FROM subject ORDER BY id");
  }

  async subjectExists(subjectId) {
    const rows = await this.db.query("SELECT 1 FROM subject WHERE id = $1", [subjectId]);
    return rows.length > 0;
  }

  async create({ subjectId, name, email, body }) {
    const rows = await this.db.query(
      `INSERT INTO contact_message (subject_id, sender_name, sender_email, body)
       VALUES ($1, $2, $3, $4)
       RETURNING id, status, created_at`,
      [subjectId, name, email, body],
    );
    return rows[0];
  }

  // status optionnel : filtre "nouveau", "lu" ou "traite"
  async findAll({ status } = {}) {
    const params = [];
    let where = "";
    if (status) {
      params.push(status);
      where = "WHERE m.status = $1";
    }
    return this.db.query(
      `SELECT m.id, m.sender_name, m.sender_email, m.body, m.status, m.created_at,
              s.label AS subject,
              COUNT(r.id)::int AS reply_count
       FROM contact_message m
       INNER JOIN subject s ON s.id = m.subject_id
       LEFT JOIN reply r    ON r.message_id = m.id
       ${where}
       GROUP BY m.id, s.label
       ORDER BY m.created_at DESC`,
      params,
    );
  }

  async findById(id) {
    const rows = await this.db.query(
      `SELECT m.id, m.sender_name, m.sender_email, m.body, m.status, m.created_at,
              s.label AS subject
       FROM contact_message m
       INNER JOIN subject s ON s.id = m.subject_id
       WHERE m.id = $1`,
      [id],
    );
    return rows[0] ?? null;
  }

  async findReplies(messageId) {
    return this.db.query(
      "SELECT id, body, created_at FROM reply WHERE message_id = $1 ORDER BY created_at",
      [messageId],
    );
  }

  async updateStatus(id, status) {
    await this.db.query("UPDATE contact_message SET status = $1 WHERE id = $2", [status, id]);
  }

  // Ajoute une réponse ET passe le message en "traite" : tout ou rien (transaction)
  async addReply(messageId, body) {
    return this.db.transaction(async (tx) => {
      const rows = await tx.query(
        "INSERT INTO reply (message_id, body) VALUES ($1, $2) RETURNING id, body, created_at",
        [messageId, body],
      );
      await tx.query("UPDATE contact_message SET status = 'traite' WHERE id = $1", [messageId]);
      return rows[0];
    });
  }

  // Renvoie true si une ligne a été supprimée (les réponses suivent par ON DELETE CASCADE)
  async delete(id) {
    const rows = await this.db.query("DELETE FROM contact_message WHERE id = $1 RETURNING id", [id]);
    return rows.length > 0;
  }

  async countUnanswered() {
    const rows = await this.db.query(
      `SELECT COUNT(*)::int AS count
       FROM contact_message m
       LEFT JOIN reply r ON r.message_id = m.id
       WHERE r.id IS NULL`,
    );
    return rows[0].count;
  }
}
