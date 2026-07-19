import { useEffect, useState } from "react";
import Modal from "./Modal";
import { customersApi, ordersApi } from "../api/resources";
import { apiError } from "../api/client";
import { useToast } from "../hooks/useToast";
import { todayISO } from "../utils/format";

// Add / edit an order. If `lockedCustomer` is passed the customer picker is
// hidden and pre-set (used from the customer detail page).
export default function OrderForm({ lockedCustomer, initial, onClose, onSaved }) {
  const toast = useToast();
  const isNew = !initial?.id;
  const [customers, setCustomers] = useState([]);
  const [form, setForm] = useState({
    customer: lockedCustomer?.id || initial?.customer || "",
    description: initial?.description || "",
    total_amount: initial?.total_amount || "",
    order_date: initial?.order_date || todayISO(),
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!lockedCustomer) {
      customersApi
        .list()
        .then(({ data }) => setCustomers(data))
        .catch((err) => toast.error(apiError(err)));
    }
  }, [lockedCustomer]);

  function set(key, val) {
    setForm((f) => ({ ...f, [key]: val }));
  }

  async function submit(e) {
    e.preventDefault();
    if (!form.customer) return toast.error("Please pick a customer.");
    if (!(Number(form.total_amount) > 0)) return toast.error("Total amount must be greater than 0.");
    setBusy(true);
    try {
      const payload = { ...form, customer: Number(form.customer) };
      if (isNew) await ordersApi.create(payload);
      else await ordersApi.update(initial.id, payload);
      toast.success(isNew ? "Order created." : "Order updated.");
      onSaved();
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={isNew ? "Add order" : "Edit order"}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn--primary" form="order-form" type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      <form id="order-form" className="form" onSubmit={submit}>
        {lockedCustomer ? (
          <div className="field">
            <span className="field-label">Customer</span>
            <div className="locked-value">{lockedCustomer.name}</div>
          </div>
        ) : (
          <label className="field">
            <span className="field-label">Customer *</span>
            <select className="input" value={form.customer} onChange={(e) => set("customer", e.target.value)} required>
              <option value="">Select a customer…</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.phone})
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span className="field-label">Description *</span>
          <input
            className="input"
            value={form.description}
            onChange={(e) => set("description", e.target.value)}
            placeholder="e.g. Cement bags x 20"
            required
            autoFocus={!!lockedCustomer}
          />
        </label>
        <label className="field">
          <span className="field-label">Total amount (Rs) *</span>
          <input
            className="input"
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            value={form.total_amount}
            onChange={(e) => set("total_amount", e.target.value)}
            required
          />
        </label>
        <label className="field">
          <span className="field-label">Order date</span>
          <input className="input" type="date" value={form.order_date} onChange={(e) => set("order_date", e.target.value)} />
        </label>
      </form>
    </Modal>
  );
}
