import { AppError } from "../errors/AppError.js";

// Middleware d'erreur unique : les routes font next(err) ou laissent
// Express 5 capturer les erreurs des fonctions async.
// eslint-disable-next-line no-unused-vars
export default function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    const body = { message: err.message };
    if (err.details?.length) body.errors = err.details;
    return res.status(err.status).json(body);
  }
  console.error(err);
  // Pas de détail technique renvoyé au client en cas d'erreur inattendue
  res.status(500).json({ message: "Erreur serveur, veuillez réessayer" });
}
