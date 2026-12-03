import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Mail, Trash2, Send } from "lucide-react";

const API = import.meta.env.VITE_BACK_URL;
const STATUS_LABELS = { nouveau: "Nouveau", lu: "Lu", traite: "Traité" };
const STATUS_BADGES = { nouveau: "badge-error", lu: "badge-warning", traite: "badge-success" };

// Messagerie de contact : liste, lecture, réponse et suppression (données PostgreSQL)
export default function MessagesAdmin() {
  const [messages, setMessages] = useState([]);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  // Appel commun : cookie JWT envoyé, redirection vers /login si 401/403
  async function api(path, options = {}) {
    const response = await fetch(`${API}${path}`, {
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      ...options,
    });
    if (response.status === 401 || response.status === 403) {
      navigate("/login");
      throw new Error("Accès refusé");
    }
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.message || "Erreur serveur");
    }
    return response.status === 204 ? null : response.json();
  }

  async function getMessages() {
    try {
      const query = filter ? `?status=${filter}` : "";
      const data = await api(`admin/messages${query}`);
      setMessages(data.messages);
    } catch (err) {
      setError(err.message);
    }
  }

  async function openMessage(id) {
    try {
      const data = await api(`admin/messages/${id}`);
      setSelected(data.message);
      setReplyText("");
      getMessages(); // le statut a pu passer de "nouveau" à "lu"
    } catch (err) {
      setError(err.message);
    }
  }

  async function sendReply(e) {
    e.preventDefault();
    try {
      await api(`admin/messages/${selected.id}/replies`, {
        method: "POST",
        body: JSON.stringify({ body: replyText }),
      });
      openMessage(selected.id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function deleteMessage(id) {
    if (!window.confirm("Supprimer ce message et ses réponses ?")) return;
    try {
      await api(`admin/messages/${id}`, { method: "DELETE" });
      setSelected(null);
      getMessages();
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    getMessages();
  }, [filter]);

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-bold">Messages</h2>
        <select
          className="select select-bordered select-sm"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label="Filtrer par statut"
        >
          <option value="">Tous</option>
          <option value="nouveau">Nouveaux</option>
          <option value="lu">Lus</option>
          <option value="traite">Traités</option>
        </select>
      </div>

      {error && <p className="text-red-500 mb-4">{error}</p>}

      <div className="grid lg:grid-cols-2 gap-6">
        <ul className="space-y-2">
          {messages.length === 0 && <li className="text-gray-500">Aucun message.</li>}
          {messages.map((message) => (
            <li key={message.id}>
              <button
                onClick={() => openMessage(message.id)}
                className={`w-full text-left p-3 rounded-lg border ${
                  selected?.id === message.id ? "border-emerald-500" : "border-gray-200"
                }`}
              >
                <div className="flex justify-between items-center">
                  <span className="font-medium">{message.sender_name}</span>
                  <span className={`badge badge-sm ${STATUS_BADGES[message.status]}`}>
                    {STATUS_LABELS[message.status]}
                  </span>
                </div>
                <p className="text-sm text-gray-500">
                  {message.subject} · {new Date(message.created_at).toLocaleDateString("fr-FR")} ·{" "}
                  {message.reply_count} réponse(s)
                </p>
              </button>
            </li>
          ))}
        </ul>

        {selected && (
          <article className="border border-gray-200 rounded-lg p-4 space-y-4">
            <header className="flex justify-between items-start">
              <div>
                <h3 className="font-semibold">{selected.subject}</h3>
                <p className="text-sm text-gray-500 flex items-center gap-1">
                  <Mail size={14} />
                  <a href={`mailto:${selected.sender_email}`}>{selected.sender_email}</a>
                </p>
              </div>
              <button
                onClick={() => deleteMessage(selected.id)}
                className="btn btn-ghost btn-sm text-red-500"
                aria-label="Supprimer le message"
              >
                <Trash2 size={16} />
              </button>
            </header>

            <p className="whitespace-pre-line">{selected.body}</p>

            {selected.replies.map((reply) => (
              <div key={reply.id} className="bg-emerald-50 rounded p-3 text-sm">
                <p className="whitespace-pre-line">{reply.body}</p>
                <p className="text-gray-500 mt-1">
                  {new Date(reply.created_at).toLocaleString("fr-FR")}
                </p>
              </div>
            ))}

            <form onSubmit={sendReply} className="space-y-2">
              <textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                required
                rows={3}
                placeholder="Note de réponse..."
                className="textarea textarea-bordered w-full"
              />
              <button type="submit" className="btn btn-sm bg-emerald-500 text-white border-none">
                Enregistrer la réponse <Send size={14} />
              </button>
            </form>
          </article>
        )}
      </div>
    </div>
  );
}
