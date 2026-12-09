import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import createApp from "../../createApp.js";
import MessageService from "../../services/MessageService.js";
import { ForbiddenError, UnauthorizedError } from "../../errors/AppError.js";
import User from "../../models/user.model.js";

// Tests d'intégration HTTP : la vraie application Express (routes, middlewares,
// gestion d'erreurs) avec de faux services, sans base de données.

function cookieFor(role) {
  const token = jwt.sign({ id: "665f1c2a9b1e8a0012345678", role }, process.env.JWT_SECRET);
  return [`token=${token}`];
}

describe("API HTTP", () => {
  let app;
  let messageRepository;
  let authService;
  let statsService;

  beforeEach(() => {
    messageRepository = {
      findAllSubjects: vi.fn().mockResolvedValue([{ id: 1, label: "Autre" }]),
      subjectExists: vi.fn().mockResolvedValue(true),
      create: vi.fn().mockResolvedValue({ id: 12 }),
      findAll: vi.fn().mockResolvedValue([{ id: 12, subject: "Autre" }]),
      delete: vi.fn().mockResolvedValue(true),
    };
    authService = { login: vi.fn(), register: vi.fn(), verifyEmail: vi.fn() };
    statsService = { track: vi.fn(), dashboard: vi.fn().mockResolvedValue({ total: 0 }) };

    app = createApp({
      authService,
      messageService: new MessageService(messageRepository),
      statsService,
      frontUrl: "http://localhost:5173",
      healthCheck: async () => ({ mongodb: true, postgres: true }),
    });
  });

  it("GET /health renvoie 200", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });

  it("GET /route-inconnue renvoie 404 en JSON", async () => {
    const res = await request(app).get("/route-inconnue");
    expect(res.status).toBe(404);
  });

  describe("POST /contact", () => {
    it("201 avec un formulaire valide", async () => {
      const res = await request(app).post("/contact").send({
        name: "Alice",
        email: "alice@example.com",
        subjectId: 1,
        message: "Bonjour, un devis svp.",
      });
      expect(res.status).toBe(201);
      expect(res.body.id).toBe(12);
    });

    it("400 avec la liste des erreurs si le formulaire est invalide", async () => {
      const res = await request(app).post("/contact").send({ name: "A" });
      expect(res.status).toBe(400);
      expect(res.body.errors.length).toBeGreaterThan(0);
      expect(messageRepository.create).not.toHaveBeenCalled();
    });
  });

  describe("GET /admin/messages (route protégée)", () => {
    it("401 sans cookie", async () => {
      const res = await request(app).get("/admin/messages");
      expect(res.status).toBe(401);
    });

    it("403 avec un compte user", async () => {
      const res = await request(app).get("/admin/messages").set("Cookie", cookieFor("user"));
      expect(res.status).toBe(403);
    });

    it("200 avec un compte admin", async () => {
      const res = await request(app).get("/admin/messages").set("Cookie", cookieFor("admin"));
      expect(res.status).toBe(200);
      expect(res.body.messages).toHaveLength(1);
    });
  });

  describe("GET /admin/profil (page « Mon profil »)", () => {
    it("200 avec le profil de l'admin connecté", async () => {
      const select = vi.fn().mockResolvedValue({ email: "admin@example.com", firstname: "Quentin" });
      const findById = vi.spyOn(User, "findById").mockReturnValue({ select });

      const res = await request(app).get("/admin/profil").set("Cookie", cookieFor("admin"));

      expect(res.status).toBe(200);
      expect(res.body.user.email).toBe("admin@example.com");
      expect(findById).toHaveBeenCalledWith("665f1c2a9b1e8a0012345678");
      expect(select).toHaveBeenCalledWith("-password");
      findById.mockRestore();
    });

    it("403 avec un compte user", async () => {
      const res = await request(app).get("/admin/profil").set("Cookie", cookieFor("user"));
      expect(res.status).toBe(403);
    });
  });

  it("DELETE /admin/messages/:id renvoie 204", async () => {
    const res = await request(app).delete("/admin/messages/12").set("Cookie", cookieFor("admin"));
    expect(res.status).toBe(204);
    expect(messageRepository.delete).toHaveBeenCalledWith(12);
  });

  it("POST /stats/views transmet le User-Agent au service", async () => {
    const res = await request(app)
      .post("/stats/views")
      .set("User-Agent", "iPhone")
      .send({ page: "home" });
    expect(res.status).toBe(204);
    expect(statsService.track).toHaveBeenCalledWith({ page: "home" }, "iPhone");
  });

  describe("POST /login", () => {
    it("pose un cookie httpOnly, Secure, SameSite=None", async () => {
      authService.login.mockResolvedValue({
        token: "jwt",
        user: { id: 1, email: "a@example.com", role: "admin" },
      });
      const res = await request(app).post("/login").send({ email: "a@example.com", password: "x" });

      expect(res.status).toBe(200);
      const cookie = res.headers["set-cookie"][0];
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/Secure/);
      expect(cookie).toMatch(/SameSite=None/);
    });

    it("403 si le compte n'est pas validé", async () => {
      authService.login.mockRejectedValue(new ForbiddenError("Compte non validé"));
      const res = await request(app).post("/login").send({});
      expect(res.status).toBe(403);
    });

    it("401 si les identifiants sont faux", async () => {
      authService.login.mockRejectedValue(new UnauthorizedError("Email ou mot de passe incorrect"));
      const res = await request(app).post("/login").send({});
      expect(res.status).toBe(401);
    });
  });

  it("une erreur inattendue renvoie 500 sans détail technique", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    authService.login.mockRejectedValue(new Error("connexion MongoDB perdue"));
    const res = await request(app).post("/login").send({});
    expect(res.status).toBe(500);
    expect(res.body.message).not.toMatch(/MongoDB/);
  });
});
