import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import Spinner from "../components/Spinner";
import EmptyState from "../components/EmptyState";
import StatusBadge from "../components/StatusBadge";
import Modal from "../components/Modal";
import ConfirmDialog from "../components/ConfirmDialog";
import WhatsAppButton from "../components/WhatsAppButton";
import OrderForm from "../components/OrderForm";
import { ordersApi, paymentsApi } from "../api/resources";
import { apiError } from "../api/client";
import { useToast } from "../hooks/useToast";
import { formatMoney, formatDate, todayISO } from "../utils/format";
import { orderReminderMessage } from "../utils/whatsapp";

export default function OrderDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [addingPayment, setAddingPayment] = useState(false);
  const [editingOrder, setEditingOrder] = useState(false);
  const [deletingPayment, setDeletingPayment] = useState(null);
  const [deletingOrder, setDeletingOrder] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const { data } = await ordersApi.get(id);
      setOrder(data);
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [id]);

  if (loading) return <Spinner />;
  if (!order) return <EmptyState icon="🔍" title="Order not found" />;

  const payments = order.payments || [];

  return (
    <div className="page">
      <PageHeader
        title={order.description}
        subtitle={order.customer_name}
        onBack={() => navigate(-1)}
        action={
          <div className="header-actions">
            <button className="icon-btn" aria-label="Edit order" onClick={() => setEditingOrder(true)}>
              ✏️
            </button>
            <button className="icon-btn" aria-label="Delete order" onClick={() => setDeletingOrder(true)}>
              🗑️
            </button>
          </div>
        }
      />

      <div className="card order-summary">
        <div className="summary-grid">
          <div className="summary-cell">
            <small>Total</small>
            <strong>{formatMoney(order.total_amount)}</strong>
          </div>
          <div className="summary-cell">
            <small>Received</small>
            <strong className="amount-clear">{formatMoney(order.amount_received)}</strong>
          </div>
          <div className="summary-cell">
            <small>Balance</small>
            <strong className={Number(order.balance) > 0 ? "amount-due" : "amount-clear"}>
              {formatMoney(order.balance)}
            </strong>
          </div>
          <div className="summary-cell">
            <small>Status</small>
            <StatusBadge status={order.status} />
          </div>
        </div>
        <div className="summary-meta">Order date: {formatDate(order.order_date)}</div>
        {order.status === "PENDING" && (
          <WhatsAppButton phone={order.customer_phone} message={orderReminderMessage(order.customer_name, order)} />
        )}
      </div>

      <div className="section-head">
        <h2>Payments {payments.length > 0 && <span className="count-pill">{payments.length}</span>}</h2>
        <button className="btn btn--primary btn--sm" onClick={() => setAddingPayment(true)}>
          + Add payment
        </button>
      </div>

      {payments.length === 0 ? (
        <EmptyState icon="💸" title="No payments yet" hint="Record a payment (or EMI installment) below." />
      ) : (
        <ol className="timeline">
          {payments.map((p) => (
            <li key={p.id} className="timeline-item">
              <div className="timeline-dot" aria-hidden="true" />
              <div className="timeline-body">
                <div className="timeline-row">
                  <strong className="amount-clear">{formatMoney(p.amount)}</strong>
                  <button
                    className="icon-btn icon-btn--sm"
                    aria-label="Delete payment"
                    onClick={() => setDeletingPayment(p)}
                  >
                    🗑️
                  </button>
                </div>
                <div className="timeline-meta">
                  {formatDate(p.payment_date)}
                  {p.note ? ` · ${p.note}` : ""}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}

      {addingPayment && (
        <PaymentForm
          orderId={order.id}
          balance={Number(order.balance)}
          onClose={() => setAddingPayment(false)}
          onSaved={() => {
            setAddingPayment(false);
            load();
          }}
        />
      )}

      {editingOrder && (
        <OrderForm
          initial={order}
          onClose={() => setEditingOrder(false)}
          onSaved={() => {
            setEditingOrder(false);
            load();
          }}
        />
      )}

      {deletingPayment && (
        <ConfirmDialog
          title="Delete payment?"
          message={`Remove the ${formatMoney(deletingPayment.amount)} payment? The balance will be recalculated.`}
          onCancel={() => setDeletingPayment(null)}
          onConfirm={async () => {
            try {
              await paymentsApi.remove(deletingPayment.id);
              toast.success("Payment deleted.");
              setDeletingPayment(null);
              load();
            } catch (err) {
              toast.error(apiError(err));
            }
          }}
        />
      )}

      {deletingOrder && (
        <ConfirmDialog
          title="Delete order?"
          message="Delete this order and all its payments? This cannot be undone."
          onCancel={() => setDeletingOrder(false)}
          onConfirm={async () => {
            try {
              await ordersApi.remove(order.id);
              toast.success("Order deleted.");
              navigate(-1);
            } catch (err) {
              toast.error(apiError(err));
            }
          }}
        />
      )}
    </div>
  );
}

function PaymentForm({ orderId, balance, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({
    amount: balance > 0 ? String(balance) : "",
    payment_date: todayISO(),
    note: "",
  });
  const [busy, setBusy] = useState(false);

  function set(key, val) {
    setForm((f) => ({ ...f, [key]: val }));
  }

  async function submit(e) {
    e.preventDefault();
    if (!(Number(form.amount) > 0)) return toast.error("Amount must be greater than 0.");
    setBusy(true);
    try {
      await paymentsApi.create({ order: orderId, ...form });
      toast.success("Payment recorded.");
      onSaved();
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Add payment"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn--primary" form="payment-form" type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save payment"}
          </button>
        </>
      }
    >
      <form id="payment-form" className="form" onSubmit={submit}>
        <label className="field">
          <span className="field-label">Amount (Rs) *</span>
          <input
            className="input"
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            value={form.amount}
            onChange={(e) => set("amount", e.target.value)}
            required
            autoFocus
          />
        </label>
        <label className="field">
          <span className="field-label">Payment date</span>
          <input className="input" type="date" value={form.payment_date} onChange={(e) => set("payment_date", e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Note (e.g. "EMI 1 of 3", "cash")</span>
          <input className="input" value={form.note} onChange={(e) => set("note", e.target.value)} placeholder="Optional" />
        </label>
      </form>
    </Modal>
  );
}
