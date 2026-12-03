import { describe, it, expect, beforeEach, vi } from "vitest";
import StatsService from "../../services/StatsService.js";
import { ValidationError } from "../../errors/AppError.js";

const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)";
const DESKTOP_UA = "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:120.0) Firefox/120.0";

describe("StatsService", () => {
  let repository;
  let messageService;
  let service;

  beforeEach(() => {
    repository = {
      create: vi.fn(),
      countByPage: vi.fn().mockResolvedValue([
        { page: "home", views: 10 },
        { page: "cv", views: 5 },
      ]),
      countByDay: vi.fn().mockResolvedValue([]),
      topProjects: vi.fn().mockResolvedValue([]),
    };
    messageService = { countUnanswered: vi.fn().mockResolvedValue(2) };
    service = new StatsService(repository, messageService);
  });

  it.each([
    [IPHONE_UA, "mobile"],
    [DESKTOP_UA, "desktop"],
    [undefined, "desktop"],
  ])("detectDevice(%s) renvoie %s", (userAgent, expected) => {
    expect(StatsService.detectDevice(userAgent)).toBe(expected);
  });

  it("enregistre une vue avec l'appareil déduit du User-Agent", async () => {
    await service.track({ page: "projet", projectRef: "665f1c2a9b1e8a0012345678" }, IPHONE_UA);
    expect(repository.create).toHaveBeenCalledWith({
      page: "projet",
      projectRef: "665f1c2a9b1e8a0012345678",
      device: "mobile",
    });
  });

  it("refuse une page hors liste blanche", async () => {
    await expect(service.track({ page: "../admin" }, DESKTOP_UA)).rejects.toThrow(ValidationError);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it("refuse une référence de projet qui n'est pas un ObjectId", async () => {
    await expect(service.track({ page: "projet", projectRef: "1 OR 1=1" })).rejects.toThrow(
      ValidationError,
    );
  });

  it("calcule le total des vues du tableau de bord", async () => {
    const dashboard = await service.dashboard("7");
    expect(repository.countByPage).toHaveBeenCalledWith(7);
    expect(dashboard.total).toBe(15);
    expect(dashboard.unansweredMessages).toBe(2);
  });

  it.each([0, 366, "abc"])("refuse la période %s", async (days) => {
    await expect(service.dashboard(days)).rejects.toThrow(ValidationError);
  });
});
