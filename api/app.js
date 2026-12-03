// Point d'entrée du serveur : crée les objets (base, repositories, services),
// les assemble, puis démarre Express.
import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcrypt";

import createApp from "./createApp.js";
import Database from "./db/Database.js";
import User from "./models/user.model.js";
import MessageRepository from "./repositories/MessageRepository.js";
import PageViewRepository from "./repositories/PageViewRepository.js";
import AuthService from "./services/AuthService.js";
import MessageService from "./services/MessageService.js";
import StatsService from "./services/StatsService.js";
import sendConfirmationEmail from "./middleware/sendConfirmationEmail.js";

const PORT = process.env.PORT || 3000;

// Arrêt immédiat si une variable indispensable manque (plutôt qu'une erreur plus tard)
const REQUIRED_ENV = ["MONGO_URI", "DATABASE_URL", "JWT_SECRET", "FRONT_URL"];
const missing = REQUIRED_ENV.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error(`Variables d'environnement manquantes : ${missing.join(", ")}`);
  process.exit(1);
}

const db = new Database(process.env.DATABASE_URL, {
  ssl: process.env.DATABASE_SSL === "true",
});

const messageService = new MessageService(new MessageRepository(db));
const statsService = new StatsService(new PageViewRepository(db), messageService);
const authService = new AuthService({
  userModel: User,
  hasher: bcrypt,
  sendEmail: sendConfirmationEmail,
  jwtSecret: process.env.JWT_SECRET,
  frontUrl: process.env.FRONT_URL,
});

const app = createApp({
  authService,
  messageService,
  statsService,
  frontUrl: process.env.FRONT_URL,
  healthCheck: async () => ({
    mongodb: mongoose.connection.readyState === 1,
    postgres: await db.query("SELECT 1").then(() => true, () => false),
  }),
});

try {
  await mongoose.connect(process.env.MONGO_URI);
  await db.query("SELECT 1");
  console.log("Connexion MongoDB et PostgreSQL établie avec succès !");
  app.listen(PORT, () => console.log(`Le serveur tourne sur le port : ${PORT}`));
} catch (err) {
  console.error("Impossible de démarrer le serveur :", err.message);
  process.exit(1);
}
