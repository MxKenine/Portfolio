-- Jeu de données de démonstration (environnement local et tests uniquement)
-- Usage : npm run db:seed

INSERT INTO contact_message (subject_id, sender_name, sender_email, body, status, created_at) VALUES
  ((SELECT id FROM subject WHERE label = 'Proposition de projet'), 'Alice Martin', 'alice@example.com',
   'Bonjour, je souhaite refaire le site de ma boulangerie.', 'traite', NOW() - INTERVAL '10 days'),
  ((SELECT id FROM subject WHERE label = 'Offre d''emploi'), 'Agence Web Pau', 'rh@example.com',
   'Nous recrutons un développeur junior, êtes-vous disponible ?', 'lu', NOW() - INTERVAL '3 days'),
  ((SELECT id FROM subject WHERE label = 'Question technique'), 'Bruno Lefèvre', 'bruno@example.com',
   'Quelle stack utilisez-vous pour ce portfolio ?', 'nouveau', NOW() - INTERVAL '1 day');

INSERT INTO reply (message_id, body) VALUES
  ((SELECT id FROM contact_message WHERE sender_email = 'alice@example.com'),
   'Bonjour Alice, avec plaisir. Je vous propose un appel cette semaine.');

INSERT INTO page_view (page, project_ref, device, viewed_at) VALUES
  ('home',   NULL, 'desktop', NOW() - INTERVAL '5 days'),
  ('home',   NULL, 'mobile',  NOW() - INTERVAL '2 days'),
  ('home',   NULL, 'desktop', NOW() - INTERVAL '1 day'),
  ('projets', NULL, 'mobile', NOW() - INTERVAL '1 day'),
  ('projet', '665f1c2a9b1e8a0012345678', 'desktop', NOW() - INTERVAL '1 day'),
  ('projet', '665f1c2a9b1e8a0012345678', 'mobile',  NOW() - INTERVAL '2 hours'),
  ('cv',     NULL, 'desktop', NOW() - INTERVAL '40 days');
