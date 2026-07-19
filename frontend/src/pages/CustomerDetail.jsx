import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import Spinner from "../components/Spinner";
import EmptyState from "../components/EmptyState";
import StatusBadge from "../components/StatusBadge";
import WhatsAppButton from "../components/WhatsAppButton";
import OrderForm from "../components/OrderForm";
import { customersApi, ordersApi } from "../api/resources";
import { apiError } from "../api/client";
import { useToast } from "../hooks/useToast";
import { formatMoney, formatDate } from "../utils/format";
import { customerReminderMessage } from "../utils/whatsapp";

export default function CustomerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [customer, setCustomer] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [c, o] = await Promise.all([customersApi.get(id), ordersApi.list({ customer: id })]);
      setCustomer(c.data);
      setOrders(o.data);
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
  if (!customer) return <EmptyState icon="🔍" title="Customer not found" />;

  const totalBalance = orders.reduce((sum, o) => sum + Number(o.balance || 0), 0);
  const hasPending = orders.some((o) => o.status === "PENDING");

  return (
    <div className="page">
      <PageHeader title={customer.name} subtitle={customer.phone} onBack={() => navigate("/customers")} />

      <div className="card detail-summary">
        <div className="summary-row">
          <span>Total balance</span>
          <strong className={totalBalance > 0 ? "amount-due" : "amount-clear"}>
            {formatMoney(totalBalance)}
          </strong>
        </div>
        {customer.notes && <p className="detail-notes">{customer.notes}</p>}
        {hasPending && (
          <WhatsAppButton
            phone={customer.phone}
            message={customerReminderMessage(customer, orders)}
            label="Send WhatsApp reminder"
          />
        )}
      </div>

      <div className="section-head">
        <h2>Orders</h2>
        <button className="btn btn--primary btn--sm" onClick={() => setAdding(true)}>
          + Add order
        </button>
      </div>

      {orders.length === 0 ? (
        <EmptyState icon="🧾" title="No orders yet" hint="Add an order to record goods given on credit." />
      ) : (
        <div className="card-list">
          {orders.map((o) => (
            <div
              key={o.id}
              className="card order-card"
              role="button"
              tabIndex={0}
              onClick={() => navigate(`/orders/${o.id}`)}
              onKeyDown={(e) => e.key === "Enter" && navigate(`/orders/${o.id}`)}
            >
              <div className="order-main">
                <div className="order-desc">{o.description}</div>
                <div className="order-sub">{formatDate(o.order_date)}</div>
              </div>
              <div className="order-figures">
                <span className={Number(o.balance) > 0 ? "amount-due" : "amount-clear"}>
                  {formatMoney(o.balance)}
                </span>
                <StatusBadge status={o.status} />
              </div>
            </div>
          ))}
        </div>
      )}

      {adding && (
        <OrderForm
          lockedCustomer={customer}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            load();
          }}
        />
      )}
    </div>
  );
}
