// ---------------------------------------------------------------------------
// MOCK / DUMMY API — lets the whole frontend run with NO backend.
//
// Every export here mirrors the real `resources.js` interface 1:1 and returns
// the SAME axios-style shape ({ data }) plus a small artificial latency so
// loading/spinner states still show. Computed fields (order balance/status,
// customer totals, dashboard aggregates) are derived at runtime from the raw
// rows in mockData.json using the exact rules the Django/DRF serializers use.
//
// Data lives in memory: create/edit/delete work within a session, and a page
// reload resets everything to the seed in mockData.json.
//
// This module is only wired up when VITE_USE_MOCK=true (see resources.js).
// ---------------------------------------------------------------------------
import seed from "./mockData.json";
import { tokenStore } from "./client";

// Deep clone so in-session mutations never touch the imported JSON module.
// JSON round-trip is fine here (pure JSON data) and works everywhere.
const clone = (v) => JSON.parse(JSON.stringify(v));
const db = {
  users: clone(seed.users),
  customers: clone(seed.customers),
  orders: clone(seed.orders),
  payments: clone(seed.payments),
};

const LATENCY = 180; // ms — enough for spinners/optimistic UI to be visible

// axios-style resolved response
const ok = (data) =>
  new Promise((resolve) => setTimeout(() => resolve({ data }), LATENCY));

// axios-style rejected error (matches what apiError() in client.js expects)
const fail = (status, data) =>
  new Promise((_, reject) =>
    setTimeout(() => reject({ response: { status, data } }), LATENCY)
  );

// ---- small helpers --------------------------------------------------------
const dec = (n) => Number(n).toFixed(2); // "50000.00" — like DRF DecimalField
const round2 = (n) => Math.round(n * 100) / 100;
const nextId = (rows) => rows.reduce((m, r) => Math.max(m, r.id), 0) + 1;
const nowIso = () => new Date().toISOString();
const todayStr = () => new Date().toISOString().slice(0, 10);
const byNewest = (a, b) => (a.created_at < b.created_at ? 1 : -1);

// ---- derived (computed) fields — identical rules to the DRF serializers ----
const paymentsFor = (orderId) => db.payments.filter((p) => p.order === orderId);

function decorateOrder(o) {
  const received = paymentsFor(o.id).reduce((s, p) => s + Number(p.amount), 0);
  const balance = Number(o.total_amount) - received;
  const cust = db.customers.find((c) => c.id === o.customer);
  return {
    ...o,
    customer_name: cust ? cust.name : "",
    customer_phone: cust ? cust.phone : "",
    amount_received: dec(received),
    balance: dec(balance),
    status: balance <= 0 ? "PAID" : "PENDING",
  };
}

function decorateOrderDetail(o) {
  return {
    ...decorateOrder(o),
    payments: paymentsFor(o.id)
      .slice()
      .sort((a, b) => (a.payment_date < b.payment_date ? -1 : 1)),
  };
}

function decorateCustomer(c) {
  const orders = db.orders.filter((o) => o.customer === c.id);
  const totalBilled = orders.reduce((s, o) => s + Number(o.total_amount), 0);
  const totalPaid = orders.reduce(
    (s, o) => s + paymentsFor(o.id).reduce((ss, p) => ss + Number(p.amount), 0),
    0
  );
  return {
    ...c,
    total_billed: dec(totalBilled),
    total_paid: dec(totalPaid),
    balance: dec(totalBilled - totalPaid),
  };
}

const meShape = ({ id, username, email, first_name, last_name, role }) => ({
  id, username, email, first_name, last_name, role,
});
const userShape = ({ password, ...rest }) => rest; // never leak the password

// =========================================================================
// AUTH
// =========================================================================
export const authApi = {
  login: (username, password) => {
    const u = db.users.find(
      (x) => x.username === username && x.password === password
    );
    if (!u)
      return fail(400, {
        non_field_errors: ["Unable to log in with the provided credentials."],
      });
    if (!u.is_active) return fail(403, { detail: "Account is deactivated." });
    // Encode the user id in the token so me() can resolve it after reload.
    return ok({ token: `mock-token-${u.id}`, user: meShape(u) });
  },
  logout: () => ok({ detail: "Logged out." }),
  me: () => {
    const id = Number(String(tokenStore.get() || "").replace("mock-token-", ""));
    const u = db.users.find((x) => x.id === id && x.is_active);
    if (!u)
      return fail(401, {
        detail: "Authentication credentials were not provided.",
      });
    return ok(meShape(u));
  },
};

// =========================================================================
// CUSTOMERS
// =========================================================================
export const customersApi = {
  list: (search) => {
    let rows = db.customers.map(decorateCustomer);
    if (search) {
      const q = String(search).toLowerCase();
      rows = rows.filter(
        (c) => c.name.toLowerCase().includes(q) || String(c.phone).includes(q)
      );
    }
    return ok(rows);
  },
  get: (id) => {
    const c = db.customers.find((x) => x.id === Number(id));
    return c ? ok(decorateCustomer(c)) : fail(404, { detail: "Not found." });
  },
  create: (data) => {
    if (!data.name) return fail(400, { name: ["This field is required."] });
    if (!data.phone) return fail(400, { phone: ["This field is required."] });
    const row = {
      id: nextId(db.customers),
      name: data.name,
      phone: data.phone,
      notes: data.notes || "",
      created_at: nowIso(),
    };
    db.customers.push(row);
    return ok(decorateCustomer(row));
  },
  update: (id, data) => {
    const c = db.customers.find((x) => x.id === Number(id));
    if (!c) return fail(404, { detail: "Not found." });
    Object.assign(c, {
      name: data.name ?? c.name,
      phone: data.phone ?? c.phone,
      notes: data.notes ?? c.notes,
    });
    return ok(decorateCustomer(c));
  },
  remove: (id) => {
    const idn = Number(id);
    // cascade delete: the customer's orders and those orders' payments
    const orderIds = db.orders.filter((o) => o.customer === idn).map((o) => o.id);
    db.payments = db.payments.filter((p) => !orderIds.includes(p.order));
    db.orders = db.orders.filter((o) => o.customer !== idn);
    db.customers = db.customers.filter((c) => c.id !== idn);
    return ok({});
  },
};

// =========================================================================
// ORDERS
// =========================================================================
export const ordersApi = {
  list: (params = {}) => {
    let rows = db.orders.map(decorateOrder);
    if (params.customer)
      rows = rows.filter((o) => o.customer === Number(params.customer));
    if (params.status) rows = rows.filter((o) => o.status === params.status);
    rows.sort(byNewest);
    return ok(rows);
  },
  get: (id) => {
    const o = db.orders.find((x) => x.id === Number(id));
    return o ? ok(decorateOrderDetail(o)) : fail(404, { detail: "Not found." });
  },
  create: (data) => {
    if (Number(data.total_amount) <= 0)
      return fail(400, { total_amount: ["Amount must be greater than 0."] });
    const row = {
      id: nextId(db.orders),
      customer: Number(data.customer),
      description: data.description || "",
      total_amount: dec(data.total_amount),
      order_date: data.order_date || todayStr(),
      created_at: nowIso(),
    };
    db.orders.push(row);
    return ok(decorateOrderDetail(row));
  },
  update: (id, data) => {
    const o = db.orders.find((x) => x.id === Number(id));
    if (!o) return fail(404, { detail: "Not found." });
    Object.assign(o, {
      customer: data.customer != null ? Number(data.customer) : o.customer,
      description: data.description ?? o.description,
      total_amount:
        data.total_amount != null ? dec(data.total_amount) : o.total_amount,
      order_date: data.order_date ?? o.order_date,
    });
    return ok(decorateOrderDetail(o));
  },
  remove: (id) => {
    const idn = Number(id);
    db.payments = db.payments.filter((p) => p.order !== idn);
    db.orders = db.orders.filter((o) => o.id !== idn);
    return ok({});
  },
};

// =========================================================================
// PAYMENTS
// =========================================================================
export const paymentsApi = {
  list: (orderId) => {
    let rows = db.payments.slice();
    if (orderId) rows = rows.filter((p) => p.order === Number(orderId));
    return ok(rows);
  },
  create: (data) => {
    if (Number(data.amount) <= 0)
      return fail(400, { amount: ["Amount must be greater than 0."] });
    if (!data.order) return fail(400, { order: ["A payment requires an order."] });
    const row = {
      id: nextId(db.payments),
      order: Number(data.order),
      amount: dec(data.amount),
      payment_date: data.payment_date || todayStr(),
      note: data.note || "",
      created_at: nowIso(),
    };
    db.payments.push(row);
    return ok(row);
  },
  remove: (id) => {
    db.payments = db.payments.filter((p) => p.id !== Number(id));
    return ok({});
  },
};

// =========================================================================
// USERS (admin only in the UI; no role enforcement needed in mock)
// =========================================================================
export const usersApi = {
  list: () =>
    ok(
      db.users
        .map(userShape)
        .sort((a, b) => (a.username < b.username ? -1 : 1))
    ),
  get: (id) => {
    const u = db.users.find((x) => x.id === Number(id));
    return u ? ok(userShape(u)) : fail(404, { detail: "Not found." });
  },
  create: (data) => {
    if (db.users.some((u) => u.username === data.username))
      return fail(400, {
        username: ["A user with that username already exists."],
      });
    const row = {
      id: nextId(db.users),
      username: data.username,
      email: data.email || "",
      first_name: data.first_name || "",
      last_name: data.last_name || "",
      role: data.role || "STAFF",
      is_active: true,
      password: data.password || "changeme123",
    };
    db.users.push(row);
    return ok(userShape(row));
  },
  update: (id, data) => {
    const u = db.users.find((x) => x.id === Number(id));
    if (!u) return fail(404, { detail: "Not found." });
    Object.assign(u, {
      username: data.username ?? u.username,
      email: data.email ?? u.email,
      role: data.role ?? u.role,
    });
    if (data.password) u.password = data.password;
    return ok(userShape(u));
  },
  remove: (id) => {
    db.users = db.users.filter((u) => u.id !== Number(id));
    return ok({});
  },
  activate: (id) => {
    const u = db.users.find((x) => x.id === Number(id));
    if (!u) return fail(404, { detail: "Not found." });
    u.is_active = true;
    return ok(userShape(u));
  },
  deactivate: (id) => {
    const u = db.users.find((x) => x.id === Number(id));
    if (!u) return fail(404, { detail: "Not found." });
    u.is_active = false;
    return ok(userShape(u));
  },
};

// =========================================================================
// DASHBOARD — replicates DashboardView aggregation + all filters
// =========================================================================
export const dashboardApi = {
  summary: (params = {}) => {
    const customerId = params.customer ? Number(params.customer) : null;
    const group = params.group === "month" ? "month" : "day";
    const from = params.date_from || null;
    const to = params.date_to || null;

    let orders = db.orders.map(decorateOrder);
    if (customerId) orders = orders.filter((o) => o.customer === customerId);

    let payments = db.payments.filter((p) => {
      if (!customerId) return true;
      const ord = db.orders.find((o) => o.id === p.order);
      return ord && ord.customer === customerId;
    });
    const inRange = payments.filter(
      (p) =>
        (!from || p.payment_date >= from) && (!to || p.payment_date <= to)
    );

    const totalBilled = orders.reduce((s, o) => s + Number(o.total_amount), 0);
    const receivedAll = payments.reduce((s, p) => s + Number(p.amount), 0);
    const receivedRange = inRange.reduce((s, p) => s + Number(p.amount), 0);
    const pending = orders.filter((o) => o.status === "PENDING").length;
    const paid = orders.filter((o) => o.status === "PAID").length;

    // ---- payments time series (day or month buckets) ----
    const buckets = {};
    inRange.forEach((p) => {
      const key =
        group === "month" ? `${p.payment_date.slice(0, 7)}-01` : p.payment_date;
      if (!buckets[key]) buckets[key] = { total: 0, count: 0 };
      buckets[key].total += Number(p.amount);
      buckets[key].count += 1;
    });
    const time_series = Object.keys(buckets)
      .sort()
      .map((k) => ({ date: k, total: round2(buckets[k].total), count: buckets[k].count }));

    // ---- top customers by outstanding balance ----
    let debtors = db.customers
      .map(decorateCustomer)
      .filter((c) => Number(c.balance) > 0);
    if (customerId) debtors = debtors.filter((c) => c.id === customerId);
    debtors.sort((a, b) => Number(b.balance) - Number(a.balance));
    const top_customers = debtors.slice(0, 8).map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      balance: c.balance,
    }));

    // ---- recent activity feed (latest orders + payments, newest first) ----
    const recentOrders = orders
      .slice()
      .sort(byNewest)
      .slice(0, 6)
      .map((o) => ({
        type: "order",
        id: o.id,
        customer_id: o.customer,
        customer: o.customer_name,
        description: o.description,
        amount: o.total_amount,
        date: o.order_date,
        created_at: o.created_at,
      }));
    const recentPayments = payments
      .slice()
      .sort(byNewest)
      .slice(0, 6)
      .map((p) => {
        const ord = db.orders.find((o) => o.id === p.order);
        const cust = ord && db.customers.find((c) => c.id === ord.customer);
        return {
          type: "payment",
          id: p.id,
          order_id: p.order,
          customer_id: ord ? ord.customer : null,
          customer: cust ? cust.name : "",
          description: p.note || (ord ? ord.description : ""),
          amount: p.amount,
          date: p.payment_date,
          created_at: p.created_at,
        };
      });
    const activity = [...recentOrders, ...recentPayments]
      .sort(byNewest)
      .slice(0, 10);

    return ok({
      total_billed: round2(totalBilled),
      total_received: round2(receivedAll),
      received_in_range: round2(receivedRange),
      total_outstanding: round2(totalBilled - receivedAll),
      pending_orders: pending,
      paid_orders: paid,
      time_series,
      top_customers,
      activity,
    });
  },
};
