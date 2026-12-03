import express from "express";

import User from "../models/user.model.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { upload } from "../middleware/upload.js";
import { SESSION_DURATION_MS } from "../services/AuthService.js";

// Le cookie est partagé entre deux domaines Render (front et API) : SameSite=None + Secure
const COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: "none" };

// Les routes ne contiennent plus de logique métier : elles traduisent
// la requête HTTP en appel au service, puis le résultat en réponse JSON.
// Les erreurs (ValidationError, UnauthorizedError...) sont gérées par errorHandler.
export default function createAuthRouter(authService) {
  const router = express.Router();

  // POST /register, crée un nouvel utilisateur (avec avatar optionnel)
  router.post("/register", upload.single("avatar"), async (req, res) => {
    await authService.register(req.body, req.file ? req.file.path : null);
    res.status(201).json({ message: "L'utilisateur a été ajouté" });
  });

  // POST /login, authentifie un utilisateur et pose un cookie JWT
  router.post("/login", async (req, res) => {
    const { token, user } = await authService.login(req.body);
    res.cookie("token", token, { ...COOKIE_OPTIONS, maxAge: SESSION_DURATION_MS });
    res.status(200).json({ message: "Connexion réussie", user, role: user.role });
  });

  // POST /login-cookie, vérifie la validité du cookie de session et renvoie l'utilisateur
  router.post("/login-cookie", verifyToken, async (req, res) => {
    const user = await User.findById(req.user.id, "-password -token");
    if (!user) {
      return res.status(401).json({ message: "Utilisateur introuvable" });
    }
    res.status(200).json({ message: "Session valide", user });
  });

  // POST /logout, supprime le cookie (mêmes options qu'à la création, sinon il reste)
  router.post("/logout", (req, res) => {
    res.clearCookie("token", COOKIE_OPTIONS);
    res.status(200).json({ message: "Disconnected" });
  });

  // GET /verify-email, active le compte utilisateur via le token reçu par email
  router.get("/verify-email", async (req, res) => {
    await authService.verifyEmail(req.query.token);
    res.json({ message: "Votre compte est activé" });
  });

  return router;
}
