import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import Modal from "../components/Modal";
import ConfirmDialog from "../components/ConfirmDialog";
import Spinner from "../components/Spinner";
import EmptyState from "../components/EmptyState";
import { customersApi } from "../api/resources";
import { apiError } from "../api/client";
import { useToast } from "../hooks/useToast";
import { formatMoney } from "../utils/format";

const EMPTY = { name: "", phone: "", notes: "" };

export default function Customers() {
  const navigate = useNavigate();
  const toast = useToast();
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null); // {..customer} or EMPTY for new
  const [deleting, setDeleting] = useState(null);

  async function load(q = "") {
    setLoading(true);
    try {
      const { data } = await customersApi.list(q);
      setList(data);
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  // Debounced search.
  useEffect(() => {
    const t = setTimeout(() => load(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  return (
    <div className="page">
      <PageHeader
        title="Customers"
        subtitle={`${list.length} customer${list.length === 1 ? "" : "s"}`}
        action={
          <button className="btn btn--primary" onClick={() => setEditing({ ...EMPTY })}>
            + Add
          </button>
        }
      />

      <div className="search-bar">
        <input
          className="input"
          type="search"
          inputMode="search"
          placeholder="Search by name or phone…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <Spinner />
      ) : list.length === 0 ? (
        <EmptyState
          icon="👥"
          title="No customers yet"
          hint="Add your first customer to start tracking credit."
          action={
            <button className="btn btn--primary" onClick={() => setEditing({ ...EMPTY })}>
              + Add customer
            </button>
          }
        />
      ) : (
        <div className="card-list">
          {list.map((c) => (
            <div
              key={c.id}
              className="card customer-card"
              onClick={() => navigate(`/customers/${c.id}`)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && navigate(`/customers/${c.id}`)}
            >
              <div className="customer-main">
                <div className="customer-name">{c.name}</div>
                <div className="customer-phone">{c.phone}</div>
              </div>
              <div className="customer-balance">
                <span className={Number(c.balance) > 0 ? "amount-due" : "amount-clear"}>
                  {formatMoney(c.balance)}
                </span>
                <small>{Number(c.balance) > 0 ? "due" : "clear"}</small>
              </div>
              <div className="card-actions" onClick={(e) => e.stopPropagation()}>
                <button className="icon-btn" aria-label="Edit" onClick={() => setEditing(c)}>
                  ✏️
                </button>
                <button className="icon-btn" aria-label="Delete" onClick={() => setDeleting(c)}>
                  🗑️
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <CustomerForm
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load(search.trim());
          }}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete customer?"
          message={`Delete "${deleting.name}"? This also deletes all their orders and payments. This cannot be undone.`}
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await customersApi.remove(deleting.id);
              toast.success("Customer deleted.");
              setDeleting(null);
              load(search.trim());
            } catch (err) {
              toast.error(apiError(err));
            }
          }}
        />
      )}
    </div>
  );
}

function CustomerForm({ initial, onClose, onSaved }) {
  const toast = useToast();
  const isNew = !initial.id;
  const [form, setForm] = useState({
    name: initial.name || "",
    phone: initial.phone || "",
    notes: initial.notes || "",
  });
  const [busy, setBusy] = useState(false);

  function set(key, val) {
    setForm((f) => ({ ...f, [key]: val }));
  }

  async function submit(e) {
    e.preventDefault();
    if (!/^\d{8,15}$/.test(form.phone)) {
      toast.error("Phone must be 8–15 digits in international format, e.g. 919876543210.");
      return;
    }
    setBusy(true);
    try {
      if (isNew) await customersApi.create(form);
      else await customersApi.update(initial.id, form);
      toast.success(isNew ? "Customer added." : "Customer updated.");
      onSaved();
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={isNew ? "Add customer" : "Edit customer"}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn--primary" form="customer-form" type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      <form id="customer-form" className="form" onSubmit={submit}>
        <label className="field">
          <span className="field-label">Name *</span>
          <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} required autoFocus />
        </label>
        <label className="field">
          <span className="field-label">Phone (international, e.g. 919876543210) *</span>
          <input
            className="input"
            type="tel"
            inputMode="tel"
            placeholder="919876543210"
            value={form.phone}
            onChange={(e) => set("phone", e.target.value.replace(/\D/g, ""))}
            required
          />
        </label>
        <label className="field">
          <span className="field-label">Notes</span>
          <textarea className="input" rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
        </label>
      </form>
    </Modal>
  );
}
