import { describe, it, expect, beforeEach, vi } from "vitest";
import MessageService from "../../services/MessageService.js";
import { ValidationError, NotFoundError } from "../../errors/AppError.js";

// Faux repository : on teste les règles métier sans base de données (mock)
function createFakeRepository() {
  return {
    findAllSubjects: vi.fn().mockResolvedValue([{ id: 1, label: "Autre" }]),
    subjectExists: vi.fn().mockResolvedValue(true),
    create: vi.fn().mockResolvedValue({ id: 42, status: "nouveau" }),
    findAll: vi.fn().mockResolvedValue([]),
    findById: vi.fn(),
    findReplies: vi.fn().mockResolvedValue([]),
    updateStatus: vi.fn(),
    addReply: vi.fn().mockResolvedValue({ id: 7, body: "Merci" }),
    delete: vi.fn(),
    countUnanswered: vi.fn().mockResolvedValue(3),
  };
}

const validForm = {
  name: "  Alice Martin ",
  email: "Alice@Example.com",
  subjectId: "1",
  message: "Bonjour, je souhaite un site vitrine.",
};

describe("MessageService", () => {
  let repository;
  let service;

  beforeEach(() => {
    repository = createFakeRepository();
    service = new MessageService(repository);
  });

  describe("send()", () => {
    it("nettoie les données puis enregistre le message", async () => {
      // Arrange : formulaire valide (fait dans validForm)
      // Act
      const result = await service.send(validForm);
      // Assert
      expect(repository.create).toHaveBeenCalledWith({
        name: "Alice Martin",
        email: "alice@example.com",
        subjectId: 1,
        body: "Bonjour, je souhaite un site vitrine.",
      });
      expect(result.id).toBe(42);
    });

    it("refuse un email invalide sans appeler la base", async () => {
      await expect(service.send({ ...validForm, email: "pas-un-email" })).rejects.toThrow(
        ValidationError,
      );
      expect(repository.create).not.toHaveBeenCalled();
    });

    it("renvoie toutes les erreurs de champ en une fois", async () => {
      const error = await service.send({ name: "A", email: "x", subjectId: "abc", message: "court" })
        .catch((e) => e);

      expect(error).toBeInstanceOf(ValidationError);
      expect(error.details).toHaveLength(4);
    });

    it("refuse un sujet qui n'existe pas en base", async () => {
      repository.subjectExists.mockResolvedValue(false);
      await expect(service.send(validForm)).rejects.toThrow(ValidationError);
      expect(repository.create).not.toHaveBeenCalled();
    });

    it("refuse un message de plus de 5000 caractères", async () => {
      await expect(service.send({ ...validForm, message: "a".repeat(5001) })).rejects.toThrow(
        ValidationError,
      );
    });
  });

  describe("list()", () => {
    it("transmet le filtre de statut au repository", async () => {
      await service.list("nouveau");
      expect(repository.findAll).toHaveBeenCalledWith({ status: "nouveau" });
    });

    it("refuse un statut inconnu", async () => {
      await expect(service.list("archive")).rejects.toThrow(ValidationError);
    });
  });

  describe("open()", () => {
    it("passe un message nouveau au statut lu", async () => {
      repository.findById.mockResolvedValue({ id: 5, status: "nouveau" });

      const message = await service.open("5");

      expect(repository.updateStatus).toHaveBeenCalledWith(5, "lu");
      expect(message.status).toBe("lu");
      expect(message.replies).toEqual([]);
    });

    it("ne modifie pas un message déjà traité", async () => {
      repository.findById.mockResolvedValue({ id: 5, status: "traite" });
      await service.open(5);
      expect(repository.updateStatus).not.toHaveBeenCalled();
    });

    it("lève NotFoundError si le message n'existe pas", async () => {
      repository.findById.mockResolvedValue(null);
      await expect(service.open(99)).rejects.toThrow(NotFoundError);
    });

    it("refuse un identifiant non numérique", async () => {
      await expect(service.open("abc")).rejects.toThrow(ValidationError);
      expect(repository.findById).not.toHaveBeenCalled();
    });
  });

  describe("reply()", () => {
    it("refuse une réponse vide", async () => {
      await expect(service.reply(5, "   ")).rejects.toThrow(ValidationError);
    });

    it("enregistre la réponse sur un message existant", async () => {
      repository.findById.mockResolvedValue({ id: 5, status: "lu" });
      const reply = await service.reply("5", " Merci ");
      expect(repository.addReply).toHaveBeenCalledWith(5, "Merci");
      expect(reply.id).toBe(7);
    });
  });

  describe("remove()", () => {
    it("lève NotFoundError si rien n'a été supprimé", async () => {
      repository.delete.mockResolvedValue(false);
      await expect(service.remove(99)).rejects.toThrow(NotFoundError);
    });
  });
});
