import express from "express";
import { verifyToken, verifyRole } from "../middleware/verifyToken.js";

// Statistiques de consultation (base PostgreSQL)
export default function createStatsRouter(statsService) {
  const router = express.Router();

  // POST /stats/views, enregistre la consultation d'une page (public)
  router.post("/stats/views", async (req, res) => {
    await statsService.track(req.body, req.get("user-agent"));
    res.status(204).end();
  });

  // GET /admin/stats?days=30, tableau de bord (admin)
  router.get("/admin/stats", verifyToken, verifyRole(["admin"]), async (req, res) => {
    res.json(await statsService.dashboard(req.query.days ?? 30));
  });

  return router;
}
