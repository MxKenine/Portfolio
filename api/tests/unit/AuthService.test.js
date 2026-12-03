import { describe, it, expect, beforeEach, vi } from "vitest";
import jwt from "jsonwebtoken";
import AuthService from "../../services/AuthService.js";
import {
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  ConflictError,
} from "../../errors/AppError.js";

const SECRET = "secret-de-test";

// Faux hasher : évite le coût de bcrypt dans les tests unitaires
const fakeHasher = {
  hash: vi.fn(async (password) => `hash(${password})`),
  compare: vi.fn(async (password, hash) => hash === `hash(${password})`),
};

function createUser(overrides = {}) {
  return {
    _id: "665f1c2a9b1e8a0012345678",
    email: "admin@example.com",
    password: "hash(MotDePasse123)",
    role: "admin",
    isActive: true,
    save: vi.fn(),
    ...overrides,
  };
}

describe("AuthService", () => {
  let User;
  let sendEmail;
  let service;

  beforeEach(() => {
    User = { findOne: vi.fn(), create: vi.fn() };
    sendEmail = vi.fn();
    service = new AuthService({
      userModel: User,
      hasher: fakeHasher,
      sendEmail,
      jwtSecret: SECRET,
      frontUrl: "https://portfolio.example.com",
    });
  });

  describe("login()", () => {
    it("renvoie un JWT contenant l'id et le rôle", async () => {
      User.findOne.mockResolvedValue(createUser());

      const { token, user } = await service.login({
        email: "Admin@Example.com",
        password: "MotDePasse123",
      });

      const payload = jwt.verify(token, SECRET);
      expect(payload.role).toBe("admin");
      expect(payload.exp - payload.iat).toBe(6 * 60 * 60);
      expect(user.email).toBe("admin@example.com");
      expect(User.findOne).toHaveBeenCalledWith({ email: "admin@example.com" });
    });

    it("refuse un compte non validé par email (bug corrigé)", async () => {
      User.findOne.mockResolvedValue(createUser({ isActive: false }));
      await expect(
        service.login({ email: "admin@example.com", password: "MotDePasse123" }),
      ).rejects.toThrow(ForbiddenError);
    });

    it("renvoie le même message que l'email existe ou non", async () => {
      User.findOne.mockResolvedValueOnce(null);
      const unknownEmail = await service
        .login({ email: "inconnu@example.com", password: "x" })
        .catch((e) => e);

      User.findOne.mockResolvedValueOnce(createUser());
      const wrongPassword = await service
        .login({ email: "admin@example.com", password: "mauvais" })
        .catch((e) => e);

      expect(unknownEmail).toBeInstanceOf(UnauthorizedError);
      expect(wrongPassword).toBeInstanceOf(UnauthorizedError);
      expect(unknownEmail.message).toBe(wrongPassword.message);
    });

    it("refuse des champs vides", async () => {
      await expect(service.login({ email: "", password: "" })).rejects.toThrow(ValidationError);
    });
  });

  describe("register()", () => {
    it("crée un compte inactif avec le rôle user et un mot de passe haché", async () => {
      User.findOne.mockResolvedValue(null);

      await service.register({
        email: "nouveau@example.com",
        password: "MotDePasse123",
        role: "admin", // tentative d'élévation de privilège ignorée
      });

      const created = User.create.mock.calls[0][0];
      expect(created.role).toBe("user");
      expect(created.isActive).toBe(false);
      expect(created.password).toBe("hash(MotDePasse123)");
      expect(created.token).toMatch(/^[a-f0-9]{64}$/);
      expect(sendEmail).toHaveBeenCalledWith(
        "nouveau@example.com",
        `https://portfolio.example.com/verify-email?token=${created.token}`,
      );
    });

    it("refuse un mot de passe de moins de 8 caractères", async () => {
      await expect(
        service.register({ email: "a@example.com", password: "court" }),
      ).rejects.toThrow(ValidationError);
      expect(User.create).not.toHaveBeenCalled();
    });

    it("refuse un email déjà utilisé", async () => {
      User.findOne.mockResolvedValue(createUser());
      await expect(
        service.register({ email: "admin@example.com", password: "MotDePasse123" }),
      ).rejects.toThrow(ConflictError);
    });
  });

  describe("verifyEmail()", () => {
    it("active le compte et supprime le token", async () => {
      const user = createUser({ isActive: false, token: "abc" });
      User.findOne.mockResolvedValue(user);

      await service.verifyEmail("abc");

      expect(user.isActive).toBe(true);
      expect(user.token).toBeUndefined();
      expect(user.save).toHaveBeenCalled();
    });

    it("refuse un token inconnu ou déjà utilisé", async () => {
      User.findOne.mockResolvedValue(null);
      await expect(service.verifyEmail("abc")).rejects.toThrow(ValidationError);
    });
  });
});
