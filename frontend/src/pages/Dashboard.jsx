import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import PageHeader from "../components/PageHeader";
import Spinner from "../components/Spinner";
import EmptyState from "../components/EmptyState";
import WhatsAppButton from "../components/WhatsAppButton";
import { customersApi, dashboardApi, ordersApi } from "../api/resources";
import { apiError } from "../api/client";
import { useToast } from "../hooks/useToast";
import { formatMoney, compactMoney, formatDate } from "../utils/format";
import { customerReminderMessage } from "../utils/whatsapp";

// Chart colors — status roles from the validated data-viz palette.
// Received = "good" green; Outstanding = "warning" amber. Two slices only,
// always shipped with a legend + direct value labels (identity never by color
// alone). Bars are a single series (app teal), so no CVD adjacency concern.
const C_RECEIVED = "#0ca30c";
const C_OUTSTANDING = "#fab219";
const C_BAR = "#0f766e";

export default function Dashboard() {
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [customers, setCustomers] = useState([]);
  const [filters, setFilters] = useState({ customer: "", date_from: "", date_to: "", group: "day" });

  // Customer list for the filter dropdown + the dues reminder messages.
  useEffect(() => {
    customersApi
      .list()
      .then(({ data }) => setCustomers(data))
      .catch(() => {});
  }, []);

  async function load() {
    setLoading(true);
    try {
      const params = {};
      Object.entries(filters).forEach(([k, v]) => {
        if (v) params[k] = v;
      });
      const { data } = await dashboardApi.summary(params);
      setData(data);
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setLoading(false);
    }
  }

  // Live re-fetch whenever a filter changes.
  useEffect(() => {
    load();
  }, [filters]);

  function set(key, val) {
    setFilters((f) => ({ ...f, [key]: val }));
  }

  const donut = useMemo(() => {
    if (!data) return [];
    return [
      { name: "Received", value: Number(data.total_received) },
      { name: "Outstanding", value: Number(data.total_outstanding) },
    ];
  }, [data]);

  const series = useMemo(() => {
    if (!data) return [];
    return data.time_series.map((row) => ({
      ...row,
      value: Number(row.total),
      label: formatDate(row.date),
    }));
  }, [data]);

  if (loading && !data) return <Spinner label="Loading dashboard…" />;
  if (!data) return <EmptyState icon="📊" title="No dashboard data" />;

  const hasDonut = donut.some((d) => d.value > 0);

  return (
    <div className="page">
      <PageHeader title="Dashboard" subtitle="Overview of credit &amp; repayments" />

      {/* Interactive filters — update every card & chart live */}
      <div className="filters card">
        <label className="field field--inline">
          <span className="field-label">Customer</span>
          <select className="input" value={filters.customer} onChange={(e) => set("customer", e.target.value)}>
            <option value="">All customers</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="filters-dates">
          <label className="field field--inline">
            <span className="field-label">From</span>
            <input className="input" type="date" value={filters.date_from} onChange={(e) => set("date_from", e.target.value)} />
          </label>
          <label className="field field--inline">
            <span className="field-label">To</span>
            <input className="input" type="date" value={filters.date_to} onChange={(e) => set("date_to", e.target.value)} />
          </label>
        </div>
        {(filters.customer || filters.date_from || filters.date_to) && (
          <button
            className="btn btn--ghost btn--sm"
            onClick={() => setFilters({ customer: "", date_from: "", date_to: "", group: "day" })}
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Summary cards */}
      <div className="stat-grid">
        <div className="stat-card stat-card--due">
          <span className="stat-label">Total Outstanding</span>
          <span className="stat-value">{formatMoney(data.total_outstanding)}</span>
        </div>
        <div className="stat-card stat-card--clear">
          <span className="stat-label">Total Received</span>
          <span className="stat-value">{formatMoney(data.total_received)}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Pending Orders</span>
          <span className="stat-value">{data.pending_orders}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Paid Orders</span>
          <span className="stat-value">{data.paid_orders}</span>
        </div>
      </div>

      {/* Charts */}
      <div className="chart-grid">
        <div className="card chart-card">
          <div className="chart-head">
            <h2>Payments received</h2>
            <div className="segmented segmented--sm">
              {["day", "month"].map((g) => (
                <button
                  key={g}
                  className={`segment ${filters.group === g ? "segment--active" : ""}`}
                  onClick={() => set("group", g)}
                >
                  {g === "day" ? "Daily" : "Monthly"}
                </button>
              ))}
            </div>
          </div>
          {series.length === 0 ? (
            <p className="chart-empty">No payments in this range.</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={series} margin={{ top: 8, right: 8, left: 8, bottom: 4 }}>
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#898781" }} tickLine={false} axisLine={{ stroke: "#e1e0d9" }} interval="preserveStartEnd" />
                <YAxis tickFormatter={compactMoney} tick={{ fontSize: 11, fill: "#898781" }} tickLine={false} axisLine={false} width={54} />
                <Tooltip
                  formatter={(v) => [formatMoney(v), "Received"]}
                  contentStyle={{ borderRadius: 10, border: "1px solid #e1e0d9", fontSize: 13 }}
                />
                <Bar dataKey="value" fill={C_BAR} radius={[4, 4, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card chart-card">
          <h2>Outstanding vs Received</h2>
          {!hasDonut ? (
            <p className="chart-empty">Nothing to show yet.</p>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie data={donut} dataKey="value" nameKey="name" innerRadius={52} outerRadius={80} paddingAngle={2} stroke="none">
                    {donut.map((entry) => (
                      <Cell key={entry.name} fill={entry.name === "Received" ? C_RECEIVED : C_OUTSTANDING} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v, n) => [formatMoney(v), n]} contentStyle={{ borderRadius: 10, border: "1px solid #e1e0d9", fontSize: 13 }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="legend">
                <span className="legend-item">
                  <span className="legend-swatch" style={{ background: C_RECEIVED }} /> Received {formatMoney(data.total_received)}
                </span>
                <span className="legend-item">
                  <span className="legend-swatch" style={{ background: C_OUTSTANDING }} /> Outstanding {formatMoney(data.total_outstanding)}
                </span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Customers with dues */}
      <div className="section-head">
        <h2>Customers with dues</h2>
      </div>
      {data.top_customers.length === 0 ? (
        <EmptyState icon="🎉" title="No outstanding dues" hint="Everyone is settled up." />
      ) : (
        <div className="card-list">
          {data.top_customers.map((c) => {
            const full = customers.find((x) => x.id === c.id);
            return (
              <div
                key={c.id}
                className="card dues-card"
                role="button"
                tabIndex={0}
                onClick={() => navigate(`/customers/${c.id}`)}
                onKeyDown={(e) => e.key === "Enter" && navigate(`/customers/${c.id}`)}
              >
                <div className="dues-main">
                  <div className="customer-name">{c.name}</div>
                  <div className="customer-phone">{c.phone}</div>
                </div>
                <div className="dues-figure amount-due">{formatMoney(c.balance)}</div>
                <div className="card-actions" onClick={(e) => e.stopPropagation()}>
                  <DuesReminder customerId={c.id} fallback={{ name: c.name, phone: c.phone }} full={full} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recent activity */}
      <div className="section-head">
        <h2>Recent activity</h2>
      </div>
      {data.activity.length === 0 ? (
        <EmptyState icon="🕒" title="No activity yet" />
      ) : (
        <div className="card activity-card">
          {data.activity.map((a) => (
            <div
              key={`${a.type}-${a.id}`}
              className="activity-row"
              role="button"
              tabIndex={0}
              onClick={() => navigate(a.type === "payment" ? `/orders/${a.order_id}` : `/orders/${a.id}`)}
              onKeyDown={(e) =>
                e.key === "Enter" && navigate(a.type === "payment" ? `/orders/${a.order_id}` : `/orders/${a.id}`)
              }
            >
              <span className={`activity-icon activity-icon--${a.type}`} aria-hidden="true">
                {a.type === "payment" ? "💸" : "🧾"}
              </span>
              <div className="activity-body">
                <div className="activity-title">
                  {a.type === "payment" ? "Payment" : "New order"} · {a.customer}
                </div>
                <div className="activity-sub">
                  {a.description} · {formatDate(a.date)}
                </div>
              </div>
              <span className={a.type === "payment" ? "amount-clear" : "amount-due"}>{formatMoney(a.amount)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Loads the customer's orders on demand so the WhatsApp message can list each
// pending order (the dashboard summary only carries the aggregate balance).
function DuesReminder({ customerId, fallback, full }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function send() {
    setBusy(true);
    try {
      const [{ data: cust }, { data: orders }] = await Promise.all([
        full ? Promise.resolve({ data: full }) : customersApi.get(customerId),
        ordersApi.list({ customer: customerId }),
      ]);
      const message = customerReminderMessage(cust || fallback, orders);
      window.open(
        `https://wa.me/${String((cust || fallback).phone).replace(/\D/g, "")}?text=${encodeURIComponent(message)}`,
        "_blank",
        "noopener,noreferrer"
      );
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <button className="btn btn--whatsapp btn--sm" onClick={send} disabled={busy}>
      <span aria-hidden="true">💬</span> {busy ? "…" : "Remind"}
    </button>
  );
}
