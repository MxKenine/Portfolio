-- =====================================================================
-- Base relationnelle du Portfolio (PostgreSQL)
-- Messagerie de contact + statistiques de consultation
--
-- MCD (Merise) :
--   SUJET (1,n) ---- concerne ---- (1,1) MESSAGE
--   MESSAGE (0,n) -- reçoit ------ (1,1) REPONSE
--   VUE_PAGE : entité indépendante (journal des consultations)
--
-- Le script est idempotent (IF NOT EXISTS) : il peut être relancé
-- à chaque déploiement sans perdre de données.
-- =====================================================================

-- Sujets proposés dans le formulaire de contact
CREATE TABLE IF NOT EXISTS subject (
  id     SERIAL       PRIMARY KEY,
  label  VARCHAR(80)  NOT NULL UNIQUE
);

-- Messages envoyés depuis la page Contact
CREATE TABLE IF NOT EXISTS contact_message (
  id            SERIAL        PRIMARY KEY,
  subject_id    INTEGER       NOT NULL REFERENCES subject(id) ON DELETE RESTRICT,
  sender_name   VARCHAR(100)  NOT NULL,
  sender_email  VARCHAR(255)  NOT NULL,
  body          TEXT          NOT NULL,
  status        VARCHAR(20)   NOT NULL DEFAULT 'nouveau'
                CHECK (status IN ('nouveau', 'lu', 'traite')),
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- Réponses de l'administrateur à un message (relation 1 message -> N réponses)
CREATE TABLE IF NOT EXISTS reply (
  id          SERIAL       PRIMARY KEY,
  message_id  INTEGER      NOT NULL REFERENCES contact_message(id) ON DELETE CASCADE,
  body        TEXT         NOT NULL,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Journal des pages consultées (statistiques)
-- project_ref contient l'identifiant MongoDB du projet consulté (lien entre les deux bases)
CREATE TABLE IF NOT EXISTS page_view (
  id           BIGSERIAL    PRIMARY KEY,
  page         VARCHAR(100) NOT NULL,
  project_ref  VARCHAR(24),
  device       VARCHAR(10)  NOT NULL DEFAULT 'desktop'
               CHECK (device IN ('mobile', 'desktop')),
  viewed_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Index : accélèrent les jointures et les filtres les plus fréquents
CREATE INDEX IF NOT EXISTS idx_message_subject   ON contact_message(subject_id);
CREATE INDEX IF NOT EXISTS idx_message_status    ON contact_message(status);
CREATE INDEX IF NOT EXISTS idx_reply_message     ON reply(message_id);
CREATE INDEX IF NOT EXISTS idx_page_view_page_at ON page_view(page, viewed_at);

-- Données de référence (insérées une seule fois grâce à ON CONFLICT)
INSERT INTO subject (label) VALUES
  ('Proposition de projet'),
  ('Offre d''emploi'),
  ('Question technique'),
  ('Autre')
ON CONFLICT (label) DO NOTHING;
