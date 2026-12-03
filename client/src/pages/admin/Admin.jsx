import React, { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";

const API = import.meta.env.VITE_BACK_URL;
const PAGE_LABELS = {
  home: "Accueil",
  projets: "Liste des projets",
  projet: "Détail d'un projet",
  cv: "CV",
  contact: "Contact",
};

export default function Admin() {
  const [user, setUser] = useState(null);
  const [stats, setStats] = useState(null);
  const [days, setDays] = useState(30);
  const navigate = useNavigate();

  async function getAdminData() {
    try {
      const response = await fetch(`${API}admin`, {
        method: "GET",
        credentials: "include",
      });
      if (!response.ok) throw new Error("Accès refusé");
      const data = await response.json();
      setUser(data.user);
    } catch (err) {
      console.log(err);
      navigate("/login");
    }
  }

  // Statistiques calculées en SQL (GROUP BY, COUNT) côté API
  async function getStats() {
    try {
      const response = await fetch(`${API}admin/stats?days=${days}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Statistiques indisponibles");
      setStats(await response.json());
    } catch (err) {
      console.log(err);
    }
  }

  useEffect(() => {
    getAdminData();
  }, []);

  useEffect(() => {
    getStats();
  }, [days]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold mb-1">Tableau de bord</h2>
        {user && <p>Bienvenue, {user.firstname || user.email} 👋</p>}
      </div>

      {stats && (
        <>
          <div className="flex items-center gap-2">
            <label htmlFor="period" className="text-sm text-gray-600">
              Période :
            </label>
            <select
              id="period"
              className="select select-bordered select-sm"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            >
              <option value={7}>7 jours</option>
              <option value={30}>30 jours</option>
              <option value={365}>1 an</option>
            </select>
          </div>

          <div className="stats shadow">
            <div className="stat">
              <div className="stat-title">Pages vues</div>
              <div className="stat-value">{stats.total}</div>
              <div className="stat-desc">sur {stats.period} jours</div>
            </div>
            <div className="stat">
              <div className="stat-title">Messages sans réponse</div>
              <div className="stat-value">{stats.unansweredMessages}</div>
              <div className="stat-desc">
                <Link to="/admin/messages" className="link">
                  Voir les messages
                </Link>
              </div>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <table className="table table-sm">
              <thead>
                <tr>
                  <th>Page</th>
                  <th className="text-right">Vues</th>
                </tr>
              </thead>
              <tbody>
                {stats.byPage.map((row) => (
                  <tr key={row.page}>
                    <td>{PAGE_LABELS[row.page] ?? row.page}</td>
                    <td className="text-right">{row.views}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <table className="table table-sm">
              <thead>
                <tr>
                  <th>Jour</th>
                  <th className="text-right">Mobile</th>
                  <th className="text-right">Ordinateur</th>
                </tr>
              </thead>
              <tbody>
                {stats.byDay.map((row) => (
                  <tr key={row.day}>
                    <td>{new Date(row.day).toLocaleDateString("fr-FR")}</td>
                    <td className="text-right">{row.mobile}</td>
                    <td className="text-right">{row.desktop}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
