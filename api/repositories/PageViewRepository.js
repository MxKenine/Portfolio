// Accès aux données des statistiques de consultation.
export default class PageViewRepository {
  constructor(db) {
    this.db = db;
  }

  async create({ page, projectRef = null, device }) {
    await this.db.query(
      "INSERT INTO page_view (page, project_ref, device) VALUES ($1, $2, $3)",
      [page, projectRef, device],
    );
  }

  async countByPage(days) {
    return this.db.query(
      `SELECT page, COUNT(*)::int AS views
       FROM page_view
       WHERE viewed_at >= NOW() - make_interval(days => $1)
       GROUP BY page
       ORDER BY views DESC`,
      [days],
    );
  }

  async countByDay(days) {
    return this.db.query(
      `SELECT TO_CHAR(DATE(viewed_at), 'YYYY-MM-DD') AS day,
              COUNT(*) FILTER (WHERE device = 'mobile')::int  AS mobile,
              COUNT(*) FILTER (WHERE device = 'desktop')::int AS desktop
       FROM page_view
       WHERE viewed_at >= NOW() - make_interval(days => $1)
       GROUP BY DATE(viewed_at)
       ORDER BY day`,
      [days],
    );
  }

  async topProjects(limit) {
    return this.db.query(
      `SELECT project_ref, views
       FROM (
         SELECT project_ref, COUNT(*)::int AS views
         FROM page_view
         WHERE project_ref IS NOT NULL
         GROUP BY project_ref
       ) AS stats
       ORDER BY views DESC
       LIMIT $1`,
      [limit],
    );
  }

  async deleteOlderThan(days) {
    const rows = await this.db.query(
      "DELETE FROM page_view WHERE viewed_at < NOW() - make_interval(days => $1) RETURNING id",
      [days],
    );
    return rows.length;
  }
}
