// Enregistre la consultation d'une page pour les statistiques (base PostgreSQL).
// Appel "fire and forget" : une erreur ne doit jamais bloquer l'affichage.
export function trackView(page, projectRef) {
  fetch(`${import.meta.env.VITE_BACK_URL}stats/views`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(projectRef ? { page, projectRef } : { page }),
    keepalive: true,
  }).catch(() => {});
}
