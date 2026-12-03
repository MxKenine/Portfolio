import { ValidationError } from "../errors/AppError.js";

// Pages que le front a le droit d'enregistrer (liste blanche)
export const TRACKED_PAGES = ["home", "projets", "projet", "cv", "contact"];
const OBJECT_ID_REGEX = /^[a-f0-9]{24}$/i;

export default class StatsService {
  constructor(pageViewRepository, messageService) {
    this.repository = pageViewRepository;
    this.messageService = messageService;
  }

  // Le type d'appareil est déduit du User-Agent, jamais envoyé par le client
  static detectDevice(userAgent = "") {
    return /mobile|android|iphone|ipad/i.test(userAgent) ? "mobile" : "desktop";
  }

  async track({ page, projectRef }, userAgent) {
    if (!TRACKED_PAGES.includes(page)) {
      throw new ValidationError("Page inconnue");
    }
    if (projectRef !== undefined && projectRef !== null && !OBJECT_ID_REGEX.test(projectRef)) {
      throw new ValidationError("Référence de projet invalide");
    }
    await this.repository.create({
      page,
      projectRef: projectRef ?? null,
      device: StatsService.detectDevice(userAgent),
    });
  }

  // Données du tableau de bord administrateur
  async dashboard(days = 30) {
    const period = Number(days);
    if (!Number.isInteger(period) || period < 1 || period > 365) {
      throw new ValidationError("La période doit être comprise entre 1 et 365 jours");
    }
    const [byPage, byDay, topProjects, unanswered] = await Promise.all([
      this.repository.countByPage(period),
      this.repository.countByDay(period),
      this.repository.topProjects(5),
      this.messageService.countUnanswered(),
    ]);
    const total = byPage.reduce((sum, row) => sum + row.views, 0);
    return { period, total, byPage, byDay, topProjects, unansweredMessages: unanswered };
  }
}
