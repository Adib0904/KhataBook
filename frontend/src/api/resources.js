import api from "./client";
import * as mock from "./mock";

// ─── DATA SOURCE SWITCH ────────────────────────────────────────────────────
// Flip the WHOLE app between your real Django/Postgres backend and the
// self-contained dummy JSON dataset with ONE env var (see frontend/.env.local):
//
//     VITE_USE_MOCK=true    → in-memory dummy data (mock.js) — NO backend needed
//     VITE_USE_MOCK=false   → real REST API (default)
//
// Nothing else in the app changes: every page imports these same names.
const USE_MOCK = String(import.meta.env.VITE_USE_MOCK).toLowerCase() === "true";

// ─── Real API (Django REST) ─────────────────────────────────────────────────
// Thin wrappers around the REST endpoints. Keeping every URL in one place means
// components never hand-build paths.
const real = {
  authApi: {
    login: (username, password) => api.post("/auth/login/", { username, password }),
    logout: () => api.post("/auth/logout/"),
    me: () => api.get("/auth/me/"),
  },

  customersApi: {
    list: (search) => api.get("/customers/", { params: search ? { search } : {} }),
    get: (id) => api.get(`/customers/${id}/`),
    create: (data) => api.post("/customers/", data),
    update: (id, data) => api.put(`/customers/${id}/`, data),
    remove: (id) => api.delete(`/customers/${id}/`),
  },

  ordersApi: {
    list: (params = {}) => api.get("/orders/", { params }),
    get: (id) => api.get(`/orders/${id}/`),
    create: (data) => api.post("/orders/", data),
    update: (id, data) => api.put(`/orders/${id}/`, data),
    remove: (id) => api.delete(`/orders/${id}/`),
  },

  paymentsApi: {
    list: (orderId) => api.get("/payments/", { params: orderId ? { order: orderId } : {} }),
    create: (data) => api.post("/payments/", data),
    remove: (id) => api.delete(`/payments/${id}/`),
  },

  usersApi: {
    list: () => api.get("/users/"),
    get: (id) => api.get(`/users/${id}/`),
    create: (data) => api.post("/users/", data),
    update: (id, data) => api.put(`/users/${id}/`, data),
    remove: (id) => api.delete(`/users/${id}/`),
    activate: (id) => api.post(`/users/${id}/activate/`),
    deactivate: (id) => api.post(`/users/${id}/deactivate/`),
  },

  dashboardApi: {
    summary: (params = {}) => api.get("/dashboard/", { params }),
  },
};

// ─── Pick the active source ─────────────────────────────────────────────────
const source = USE_MOCK ? mock : real;

export const authApi = source.authApi;
export const customersApi = source.customersApi;
export const ordersApi = source.ordersApi;
export const paymentsApi = source.paymentsApi;
export const usersApi = source.usersApi;
export const dashboardApi = source.dashboardApi;

if (USE_MOCK && import.meta.env.DEV) {
  // eslint-disable-next-line no-console
  console.info(
    "%c⚡ Ledger is running on DUMMY JSON data (VITE_USE_MOCK=true) — no backend calls are made.",
    "color:#0f766e;font-weight:bold"
  );
}
