import { useEffect, useState } from "react";
import PageHeader from "../components/PageHeader";
import Modal from "../components/Modal";
import ConfirmDialog from "../components/ConfirmDialog";
import Spinner from "../components/Spinner";
import EmptyState from "../components/EmptyState";
import { usersApi } from "../api/resources";
import { apiError } from "../api/client";
import { useToast } from "../hooks/useToast";
import { useAuth } from "../hooks/useAuth";

export default function Users() {
  const toast = useToast();
  const { user: me } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  async function load() {
    setLoading(true);
    try {
      const { data } = await usersApi.list();
      setUsers(data);
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function toggleActive(u) {
    try {
      if (u.is_active) await usersApi.deactivate(u.id);
      else await usersApi.activate(u.id);
      toast.success(`${u.username} ${u.is_active ? "deactivated" : "activated"}.`);
      load();
    } catch (err) {
      toast.error(apiError(err));
    }
  }

  return (
    <div className="page">
      <PageHeader
        title="Users"
        subtitle="Admin only"
        action={
          <button className="btn btn--primary" onClick={() => setEditing({})}>
            + Add
          </button>
        }
      />

      {loading ? (
        <Spinner />
      ) : users.length === 0 ? (
        <EmptyState icon="🔐" title="No users" />
      ) : (
        <div className="card-list">
          {users.map((u) => (
            <div key={u.id} className="card user-card">
              <div className="user-card-main">
                <div className="user-card-name">
                  {u.username}
                  {me?.id === u.id && <span className="you-pill">you</span>}
                </div>
                <div className="user-card-sub">{u.email || "—"}</div>
              </div>
              <div className="user-card-tags">
                <span className={`badge ${u.role === "ADMIN" ? "badge--admin" : "badge--staff"}`}>{u.role}</span>
                <span className={`badge ${u.is_active ? "badge--paid" : "badge--pending"}`}>
                  {u.is_active ? "Active" : "Inactive"}
                </span>
              </div>
              <div className="card-actions">
                <button className="icon-btn" aria-label="Edit" onClick={() => setEditing(u)}>
                  ✏️
                </button>
                <button
                  className="icon-btn"
                  aria-label={u.is_active ? "Deactivate" : "Activate"}
                  disabled={me?.id === u.id}
                  title={me?.id === u.id ? "You can't change your own status" : ""}
                  onClick={() => toggleActive(u)}
                >
                  {u.is_active ? "🚫" : "✅"}
                </button>
                <button
                  className="icon-btn"
                  aria-label="Delete"
                  disabled={me?.id === u.id}
                  title={me?.id === u.id ? "You can't delete yourself" : ""}
                  onClick={() => setDeleting(u)}
                >
                  🗑️
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <UserForm
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete user?"
          message={`Delete "${deleting.username}"? This cannot be undone.`}
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await usersApi.remove(deleting.id);
              toast.success("User deleted.");
              setDeleting(null);
              load();
            } catch (err) {
              toast.error(apiError(err));
            }
          }}
        />
      )}
    </div>
  );
}

function UserForm({ initial, onClose, onSaved }) {
  const toast = useToast();
  const isNew = !initial.id;
  const [form, setForm] = useState({
    username: initial.username || "",
    email: initial.email || "",
    role: initial.role || "STAFF",
    password: "",
  });
  const [busy, setBusy] = useState(false);

  function set(key, val) {
    setForm((f) => ({ ...f, [key]: val }));
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = { username: form.username, email: form.email, role: form.role };
      // Password required for new users; optional (change) for existing.
      if (form.password) payload.password = form.password;
      if (isNew) await usersApi.create(payload);
      else await usersApi.update(initial.id, payload);
      toast.success(isNew ? "User created." : "User updated.");
      onSaved();
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={isNew ? "Add user" : "Edit user"}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn--primary" form="user-form" type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      <form id="user-form" className="form" onSubmit={submit}>
        <label className="field">
          <span className="field-label">Username *</span>
          <input
            className="input"
            value={form.username}
            onChange={(e) => set("username", e.target.value)}
            autoCapitalize="none"
            required
            autoFocus
          />
        </label>
        <label className="field">
          <span className="field-label">Email</span>
          <input className="input" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Role *</span>
          <select className="input" value={form.role} onChange={(e) => set("role", e.target.value)}>
            <option value="STAFF">STAFF — manage customers/orders/payments</option>
            <option value="ADMIN">ADMIN — full access incl. users</option>
          </select>
        </label>
        <label className="field">
          <span className="field-label">
            Password {isNew ? "*" : "(leave blank to keep current)"}
          </span>
          <input
            className="input"
            type="password"
            value={form.password}
            onChange={(e) => set("password", e.target.value)}
            autoComplete="new-password"
            required={isNew}
          />
        </label>
      </form>
    </Modal>
  );
}
