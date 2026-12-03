import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";

import createAuthRouter from "./routes/auth.route.js";
import createContactRouter from "./routes/contact.route.js";
import createStatsRouter from "./routes/stats.route.js";
import adminRoute from "./routes/admin.route.js";
import cvRoute from "./routes/cv.route.js";
import projetsRoute from "./routes/projets.route.js";
import errorHandler from "./middleware/errorHandler.js";

// Construit l'application Express sans la démarrer.
// Les services sont passés en paramètre : le serveur réel fournit les vrais,
// les tests d'intégration fournissent des faux (pas besoin de base de données).
export default function createApp({ authService, messageService, statsService, frontUrl, healthCheck }) {
  const app = express();

  app.use(cors({ origin: frontUrl, credentials: true }));
  app.use(cookieParser());
  app.use(express.json({ limit: "100kb" }));

  // GET /health, utilisé par Render et par le script de déploiement
  app.get("/health", async (req, res) => {
    const checks = healthCheck ? await healthCheck() : {};
    const ok = Object.values(checks).every(Boolean);
    res.status(ok ? 200 : 503).json({ status: ok ? "ok" : "degraded", ...checks });
  });

  app.use("/", createAuthRouter(authService));
  app.use("/", createContactRouter(messageService));
  app.use("/", createStatsRouter(statsService));
  app.use("/", adminRoute);
  app.use("/", cvRoute);
  app.use("/", projetsRoute);

  app.use((req, res) => res.status(404).json({ message: "Route introuvable" }));
  app.use(errorHandler);

  return app;
}
