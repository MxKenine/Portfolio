import { describe, it, expect, vi } from "vitest";
import jwt from "jsonwebtoken";
import { verifyToken, verifyRole } from "../../middleware/verifyToken.js";

// Faux objet "res" d'Express : on enregistre le code et le corps renvoyés
function createRes() {
  const res = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res;
}

describe("verifyToken", () => {
  it("renvoie 401 sans cookie", () => {
    const res = createRes();
    const next = vi.fn();

    verifyToken({ cookies: {} }, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("renvoie 401 avec un token signé par une autre clé", () => {
    const token = jwt.sign({ id: 1, role: "admin" }, "autre-secret");
    const res = createRes();
    const next = vi.fn();

    verifyToken({ cookies: { token } }, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("renvoie 401 avec un token expiré", () => {
    const token = jwt.sign({ id: 1, role: "admin" }, process.env.JWT_SECRET, { expiresIn: -10 });
    const res = createRes();

    verifyToken({ cookies: { token } }, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(401);
  });

  it("ajoute l'utilisateur décodé à la requête et appelle next()", () => {
    const token = jwt.sign({ id: 1, role: "admin" }, process.env.JWT_SECRET);
    const req = { cookies: { token } };
    const next = vi.fn();

    verifyToken(req, createRes(), next);

    expect(next).toHaveBeenCalled();
    expect(req.user.role).toBe("admin");
  });
});

describe("verifyRole", () => {
  it("laisse passer un rôle autorisé", () => {
    const next = vi.fn();
    verifyRole(["admin"])({ user: { role: "admin" } }, createRes(), next);
    expect(next).toHaveBeenCalled();
  });

  it("renvoie 403 pour un rôle non autorisé", () => {
    const res = createRes();
    const next = vi.fn();

    verifyRole(["admin"])({ user: { role: "user" } }, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("renvoie 403 pour un rôle qui serait une sous-chaîne de 'admin'", () => {
    // Avec l'ancien appel verifyRole("admin"), "adm".includes passait : régression testée
    const res = createRes();
    verifyRole(["admin"])({ user: { role: "adm" } }, res, vi.fn());
    expect(res.status).toHaveBeenCalledWith(403);
  });
});
