import { describe, it, expect } from "vitest";
import {
  AppError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
} from "../../errors/AppError.js";

describe("Hiérarchie des erreurs", () => {
  it.each([
    [ValidationError, 400],
    [UnauthorizedError, 401],
    [ForbiddenError, 403],
    [NotFoundError, 404],
    [ConflictError, 409],
  ])("%o hérite de AppError avec le code %i", (ErrorClass, status) => {
    const error = new ErrorClass("message");

    expect(error).toBeInstanceOf(AppError);
    expect(error).toBeInstanceOf(Error);
    expect(error.status).toBe(status);
    expect(error.name).toBe(ErrorClass.name);
  });

  it("ValidationError conserve la liste des erreurs de champ", () => {
    const error = new ValidationError("Formulaire invalide", ["Nom trop court"]);
    expect(error.details).toEqual(["Nom trop court"]);
  });
});
