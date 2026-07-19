import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import Spinner from "../components/Spinner";
import EmptyState from "../components/EmptyState";
import StatusBadge from "../components/StatusBadge";
import OrderForm from "../components/OrderForm";
import { ordersApi } from "../api/resources";
import { apiError } from "../api/client";
import { useToast } from "../hooks/useToast";
import { formatMoney, formatDate } from "../utils/format";

const FILTERS = [
  { key: "", label: "All" },
  { key: "PENDING", label: "Pending" },
  { key: "PAID", label: "Paid" },
];

export default function Orders() {
  const navigate = useNavigate();
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("");
  const [adding, setAdding] = useState(false);

  async function load(statusFilter = status) {
    setLoading(true);
    try {
      const { data } = await ordersApi.list(statusFilter ? { status: statusFilter } : {});
      setOrders(data);
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(status);
  }, [status]);

  return (
    <div className="page">
      <PageHeader
        title="Orders"
        subtitle={`${orders.length} order${orders.length === 1 ? "" : "s"}`}
        action={
          <button className="btn btn--primary" onClick={() => setAdding(true)}>
            + Add
          </button>
        }
      />

      <div className="segmented">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            className={`segment ${status === f.key ? "segment--active" : ""}`}
            onClick={() => setStatus(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <Spinner />
      ) : orders.length === 0 ? (
        <EmptyState
          icon="🧾"
          title="No orders"
          hint="Create an order to record goods given on credit."
          action={
            <button className="btn btn--primary" onClick={() => setAdding(true)}>
              + Add order
            </button>
          }
        />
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
                <div className="order-sub">
                  {o.customer_name} · {formatDate(o.order_date)}
                </div>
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
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            load(status);
          }}
        />
      )}
    </div>
  );
}
