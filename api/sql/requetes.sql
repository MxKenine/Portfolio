-- =====================================================================
-- Requêtes SQL utilisées par l'API (reprises dans les repositories)
-- et commentées pour le dossier de projet.
-- Dans le code, les valeurs sont passées en paramètres ($1, $2...) :
-- requêtes préparées, ce qui protège contre l'injection SQL.
-- =====================================================================

-- 1. Créer un message (INSERT ... RETURNING renvoie la ligne créée)
INSERT INTO contact_message (subject_id, sender_name, sender_email, body)
VALUES ($1, $2, $3, $4)
RETURNING id, status, created_at;

-- 2. Lister les messages avec le libellé du sujet et le nombre de réponses
--    INNER JOIN : un message a toujours un sujet
--    LEFT JOIN  : on garde aussi les messages sans réponse (COUNT = 0)
SELECT m.id, m.sender_name, m.sender_email, m.body, m.status, m.created_at,
       s.label AS subject,
       COUNT(r.id) AS reply_count
FROM contact_message m
INNER JOIN subject s ON s.id = m.subject_id
LEFT JOIN reply r    ON r.message_id = m.id
GROUP BY m.id, s.label
ORDER BY m.created_at DESC;

-- 3. Messages sans aucune réponse (anti-jointure)
SELECT m.id, m.sender_name, m.created_at
FROM contact_message m
LEFT JOIN reply r ON r.message_id = m.id
WHERE r.id IS NULL;

-- 4. Répondre à un message : deux écritures dans une TRANSACTION
--    Si l'une échoue, ROLLBACK annule tout (atomicité, le A de ACID)
BEGIN;
INSERT INTO reply (message_id, body) VALUES ($1, $2) RETURNING id, created_at;
UPDATE contact_message SET status = 'traite' WHERE id = $1;
COMMIT;

-- 5. Nombre de vues par page sur les 30 derniers jours
--    GROUP BY regroupe, HAVING filtre APRÈS le regroupement (WHERE filtre avant)
SELECT page, COUNT(*) AS views
FROM page_view
WHERE viewed_at >= NOW() - INTERVAL '30 days'
GROUP BY page
HAVING COUNT(*) >= 1
ORDER BY views DESC;

-- 6. Vues par jour et par type d'appareil (statistique du tableau de bord)
SELECT DATE(viewed_at) AS day,
       COUNT(*) FILTER (WHERE device = 'mobile')  AS mobile,
       COUNT(*) FILTER (WHERE device = 'desktop') AS desktop
FROM page_view
WHERE viewed_at >= NOW() - make_interval(days => $1)
GROUP BY DATE(viewed_at)
ORDER BY day;

-- 7. Projets les plus consultés (sous-requête + LIMIT)
SELECT project_ref, views
FROM (
  SELECT project_ref, COUNT(*) AS views
  FROM page_view
  WHERE project_ref IS NOT NULL
  GROUP BY project_ref
) AS stats
ORDER BY views DESC
LIMIT 5;

-- 8. Supprimer un message : ses réponses partent avec lui (ON DELETE CASCADE)
DELETE FROM contact_message WHERE id = $1;

-- 9. Supprimer les statistiques de plus d'un an (RGPD : durée de conservation limitée)
DELETE FROM page_view WHERE viewed_at < NOW() - INTERVAL '1 year';
