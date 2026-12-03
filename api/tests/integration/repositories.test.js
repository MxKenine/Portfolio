import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import Database from "../../db/Database.js";
import { runSqlFile } from "../../db/migrate.js";
import MessageRepository from "../../repositories/MessageRepository.js";
import PageViewRepository from "../../repositories/PageViewRepository.js";

// Tests d'intégration SQL : vraies requêtes sur une vraie base PostgreSQL.
// Lancés seulement si TEST_DATABASE_URL est défini (CI GitHub, ou docker compose en local).
// ATTENTION : la base de test est vidée à chaque test, ne jamais pointer vers la production.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("Repositories PostgreSQL", () => {
  let db;
  let messages;
  let views;

  beforeAll(async () => {
    db = new Database(url);
    await db.query("DROP TABLE IF EXISTS reply, contact_message, page_view, subject CASCADE");
    await runSqlFile(db, "schema.sql");
    messages = new MessageRepository(db);
    views = new PageViewRepository(db);
  });

  beforeEach(async () => {
    await db.query("TRUNCATE reply, contact_message, page_view RESTART IDENTITY CASCADE");
  });

  afterAll(async () => {
    await db?.close();
  });

  async function createMessage(email = "alice@example.com") {
    const [subject] = await messages.findAllSubjects();
    return messages.create({ subjectId: subject.id, name: "Alice", email, body: "Bonjour !" });
  }

  it("schema.sql insère les 4 sujets de référence", async () => {
    const subjects = await messages.findAllSubjects();
    expect(subjects.map((s) => s.label)).toContain("Offre d'emploi");
    expect(subjects).toHaveLength(4);
  });

  it("schema.sql peut être rejoué sans erreur ni doublon", async () => {
    await runSqlFile(db, "schema.sql");
    expect(await messages.findAllSubjects()).toHaveLength(4);
  });

  it("create() renvoie l'id et le statut par défaut", async () => {
    const created = await createMessage();
    expect(created.id).toBe(1);
    expect(created.status).toBe("nouveau");
  });

  it("findAll() joint le sujet et compte les réponses", async () => {
    const { id } = await createMessage();
    await createMessage("bruno@example.com");
    await messages.addReply(id, "Merci pour votre message");

    const list = await messages.findAll();
    const answered = list.find((m) => m.id === id);

    expect(list).toHaveLength(2);
    expect(answered.subject).toBe("Proposition de projet");
    expect(answered.reply_count).toBe(1);
  });

  it("findAll() filtre par statut", async () => {
    const { id } = await createMessage();
    await createMessage("bruno@example.com");
    await messages.addReply(id, "Réponse");

    expect(await messages.findAll({ status: "traite" })).toHaveLength(1);
    expect(await messages.findAll({ status: "nouveau" })).toHaveLength(1);
  });

  it("addReply() insère la réponse et passe le message en traite (transaction)", async () => {
    const { id } = await createMessage();
    await messages.addReply(id, "Réponse");

    expect((await messages.findById(id)).status).toBe("traite");
    expect(await messages.findReplies(id)).toHaveLength(1);
  });

  it("addReply() annule tout si l'insertion échoue (ROLLBACK)", async () => {
    // message_id inexistant : la clé étrangère fait échouer l'INSERT
    await expect(messages.addReply(999, "Réponse")).rejects.toThrow();
    expect(await db.query("SELECT * FROM reply")).toHaveLength(0);
  });

  it("countUnanswered() compte les messages sans réponse", async () => {
    const { id } = await createMessage();
    await createMessage("bruno@example.com");
    await messages.addReply(id, "Réponse");
    expect(await messages.countUnanswered()).toBe(1);
  });

  it("delete() supprime aussi les réponses (ON DELETE CASCADE)", async () => {
    const { id } = await createMessage();
    await messages.addReply(id, "Réponse");

    expect(await messages.delete(id)).toBe(true);
    expect(await db.query("SELECT * FROM reply")).toHaveLength(0);
    expect(await messages.delete(id)).toBe(false);
  });

  it("la contrainte CHECK refuse un statut inconnu", async () => {
    const { id } = await createMessage();
    await expect(messages.updateStatus(id, "archive")).rejects.toThrow(/check/i);
  });

  it("une tentative d'injection SQL est stockée comme du texte", async () => {
    const [subject] = await messages.findAllSubjects();
    const evil = "'); DROP TABLE contact_message; --";
    await messages.create({ subjectId: subject.id, name: evil, email: "x@example.com", body: "test" });

    const [stored] = await messages.findAll();
    expect(stored.sender_name).toBe(evil);
  });

  it("PageViewRepository agrège les vues par page, par jour et par projet", async () => {
    await views.create({ page: "home", device: "mobile" });
    await views.create({ page: "home", device: "desktop" });
    await views.create({ page: "projet", projectRef: "665f1c2a9b1e8a0012345678", device: "mobile" });
    await db.query(
      "INSERT INTO page_view (page, device, viewed_at) VALUES ('cv', 'desktop', NOW() - INTERVAL '40 days')",
    );

    const byPage = await views.countByPage(30);
    const byDay = await views.countByDay(30);
    const top = await views.topProjects(5);

    expect(byPage).toEqual([
      { page: "home", views: 2 },
      { page: "projet", views: 1 },
    ]);
    expect(byDay).toHaveLength(1);
    expect(byDay[0]).toMatchObject({ mobile: 2, desktop: 1 });
    expect(top).toEqual([{ project_ref: "665f1c2a9b1e8a0012345678", views: 1 }]);
    expect(await views.deleteOlderThan(365)).toBe(0);
    expect(await views.deleteOlderThan(30)).toBe(1);
  });
});
