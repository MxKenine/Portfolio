import { ValidationError, NotFoundError } from "../errors/AppError.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STATUSES = ["nouveau", "lu", "traite"];

// Règles métier de la messagerie de contact.
// Le service ne connaît ni Express ni SQL : il reçoit un repository
// (injection de dépendance), ce qui permet de le tester avec un faux.
export default class MessageService {
  constructor(messageRepository) {
    this.repository = messageRepository;
  }

  async listSubjects() {
    return this.repository.findAllSubjects();
  }

  // Valide et nettoie les données du formulaire de contact
  validate({ name, email, subjectId, message }) {
    const errors = [];
    const clean = {
      name: String(name ?? "").trim(),
      email: String(email ?? "").trim().toLowerCase(),
      subjectId: Number(subjectId),
      body: String(message ?? "").trim(),
    };

    if (clean.name.length < 2 || clean.name.length > 100) {
      errors.push("Le nom doit contenir entre 2 et 100 caractères");
    }
    if (!EMAIL_REGEX.test(clean.email)) {
      errors.push("L'adresse email est invalide");
    }
    if (!Number.isInteger(clean.subjectId) || clean.subjectId <= 0) {
      errors.push("Le sujet est invalide");
    }
    if (clean.body.length < 10 || clean.body.length > 5000) {
      errors.push("Le message doit contenir entre 10 et 5000 caractères");
    }

    if (errors.length > 0) {
      throw new ValidationError("Formulaire invalide", errors);
    }
    return clean;
  }

  async send(formData) {
    const data = this.validate(formData);
    if (!(await this.repository.subjectExists(data.subjectId))) {
      throw new ValidationError("Formulaire invalide", ["Le sujet est invalide"]);
    }
    return this.repository.create(data);
  }

  async list(status) {
    if (status !== undefined && !STATUSES.includes(status)) {
      throw new ValidationError(`Statut invalide (attendu : ${STATUSES.join(", ")})`);
    }
    return this.repository.findAll({ status });
  }

  // Ouvrir un message le marque comme "lu" s'il était "nouveau"
  async open(id) {
    const message = await this.#getOrFail(id);
    if (message.status === "nouveau") {
      await this.repository.updateStatus(message.id, "lu");
      message.status = "lu";
    }
    const replies = await this.repository.findReplies(message.id);
    return { ...message, replies };
  }

  async reply(id, body) {
    const text = String(body ?? "").trim();
    if (text.length === 0) {
      throw new ValidationError("La réponse ne peut pas être vide");
    }
    await this.#getOrFail(id);
    return this.repository.addReply(Number(id), text);
  }

  async remove(id) {
    const deleted = await this.repository.delete(Number(id));
    if (!deleted) throw new NotFoundError("Message introuvable");
  }

  async countUnanswered() {
    return this.repository.countUnanswered();
  }

  // Méthode privée : partagée par open() et reply()
  async #getOrFail(id) {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw new ValidationError("Identifiant invalide");
    }
    const message = await this.repository.findById(numericId);
    if (!message) throw new NotFoundError("Message introuvable");
    return message;
  }
}
