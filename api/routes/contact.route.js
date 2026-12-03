import express from "express";
import { verifyToken, verifyRole } from "../middleware/verifyToken.js";

// Messagerie de contact (base PostgreSQL)
export default function createContactRouter(messageService) {
  const router = express.Router();
  const adminOnly = [verifyToken, verifyRole(["admin"])];

  // GET /contact/subjects, liste publique des sujets (menu déroulant du formulaire)
  router.get("/contact/subjects", async (req, res) => {
    res.json({ subjects: await messageService.listSubjects() });
  });

  // POST /contact, envoi public d'un message
  router.post("/contact", async (req, res) => {
    const message = await messageService.send(req.body);
    res.status(201).json({ message: "Message envoyé", id: message.id });
  });

  // GET /admin/messages?status=nouveau, liste des messages (admin)
  router.get("/admin/messages", ...adminOnly, async (req, res) => {
    res.json({ messages: await messageService.list(req.query.status) });
  });

  // GET /admin/messages/:id, détail d'un message et de ses réponses (admin)
  router.get("/admin/messages/:id", ...adminOnly, async (req, res) => {
    res.json({ message: await messageService.open(req.params.id) });
  });

  // POST /admin/messages/:id/replies, ajoute une réponse (admin)
  router.post("/admin/messages/:id/replies", ...adminOnly, async (req, res) => {
    const reply = await messageService.reply(req.params.id, req.body.body);
    res.status(201).json({ reply });
  });

  // DELETE /admin/messages/:id, supprime un message et ses réponses (admin)
  router.delete("/admin/messages/:id", ...adminOnly, async (req, res) => {
    await messageService.remove(req.params.id);
    res.status(204).end();
  });

  return router;
}
