import crypto from "crypto";
import jwt from "jsonwebtoken";
import {
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  ConflictError,
} from "../errors/AppError.js";

export const SESSION_DURATION_MS = 6 * 60 * 60 * 1000; // 6 h, identique pour le JWT et le cookie
export const PASSWORD_MIN_LENGTH = 8;
const GENERIC_LOGIN_ERROR = "Email ou mot de passe incorrect";

// Règles métier de l'authentification : inscription, validation par email, connexion.
// Toutes les dépendances externes sont injectées (modèle Mongoose, bcrypt, envoi d'email),
// ce qui permet de tester chaque règle sans base de données ni serveur SMTP.
export default class AuthService {
  constructor({ userModel, hasher, sendEmail, jwtSecret, frontUrl }) {
    this.User = userModel;
    this.hasher = hasher;
    this.sendEmail = sendEmail;
    this.jwtSecret = jwtSecret;
    this.frontUrl = frontUrl;
  }

  async register({ email, password, ...profile }, avatarPath = null) {
    if (!email || !password) {
      throw new ValidationError("Veuillez remplir les champs");
    }
    // La longueur est vérifiée AVANT le hachage (le hash fait toujours 60 caractères)
    if (password.length < PASSWORD_MIN_LENGTH) {
      throw new ValidationError(
        `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères`,
      );
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (await this.User.findOne({ email: normalizedEmail })) {
      throw new ConflictError("Cet email existe déjà");
    }

    const token = crypto.randomBytes(32).toString("hex");
    const { firstname, lastname, phone, age, where } = profile;
    await this.User.create({
      email: normalizedEmail,
      password: await this.hasher.hash(password, 10),
      firstname,
      lastname,
      phone,
      age,
      where,
      role: "user", // jamais "admin" depuis le site
      isActive: false,
      token,
      avatar: avatarPath,
    });

    await this.sendEmail(normalizedEmail, `${this.frontUrl}/verify-email?token=${token}`);
  }

  async verifyEmail(token) {
    if (!token) throw new ValidationError("Lien de validation invalide");
    const user = await this.User.findOne({ token });
    if (!user) throw new ValidationError("Lien de validation invalide ou déjà utilisé");
    user.isActive = true;
    user.token = undefined; // le lien ne sert qu'une fois
    await user.save();
  }

  // Renvoie { token, user } si les identifiants sont valides et le compte activé
  async login({ email, password }) {
    if (!email || !password) {
      throw new ValidationError("Veuillez remplir les champs");
    }
    const user = await this.User.findOne({ email: email.trim().toLowerCase() });
    // Même message que l'email existe ou non : pas d'énumération des comptes
    if (!user || !(await this.hasher.compare(password, user.password))) {
      throw new UnauthorizedError(GENERIC_LOGIN_ERROR);
    }
    if (!user.isActive) {
      throw new ForbiddenError("Veuillez valider votre compte via le lien reçu par email");
    }
    if (!this.jwtSecret) {
      throw new Error("JWT_SECRET n'est pas défini");
    }

    const token = jwt.sign({ id: user._id, role: user.role }, this.jwtSecret, {
      expiresIn: SESSION_DURATION_MS / 1000,
    });
    return { token, user: { id: user._id, email: user.email, role: user.role } };
  }
}
