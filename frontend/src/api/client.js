import axios from "axios";

// Base URL: in dev, Vite proxies /api -> Django (see vite.config.js).
// In production set the deployed backend base URL, e.g.
//   VITE_API_BASE_URL=https://your-backend.example.com
// Either VITE_API_BASE_URL or VITE_API_BASE is accepted; a trailing "/api" is
// appended automatically if the value doesn't already end in it.
const rawBase = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_BASE || "";
const baseURL = rawBase
  ? rawBase.replace(/\/+$/, "").replace(/\/api$/, "") + "/api"
  : "/api";

const TOKEN_KEY = "ledger_token";

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

const api = axios.create({ baseURL });

// Attach the auth token to every request if present.
api.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.Authorization = `Token ${token}`;
  return config;
});

// On 401 anywhere, drop the token so the app bounces back to /login.
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response && err.response.status === 401) {
      tokenStore.clear();
      if (!window.location.pathname.startsWith("/login")) {
        window.location.assign("/login");
      }
    }
    return Promise.reject(err);
  }
);

// Turn a DRF error payload into a single readable string.
export function apiError(err, fallback = "Something went wrong.") {
  const data = err?.response?.data;
  if (!data) return err?.message || fallback;
  if (typeof data === "string") return data;
  if (data.detail) return data.detail;
  const parts = [];
  for (const [key, val] of Object.entries(data)) {
    const msg = Array.isArray(val) ? val.join(" ") : String(val);
    parts.push(key === "non_field_errors" ? msg : `${key}: ${msg}`);
  }
  return parts.join(" ") || fallback;
}

export default api;
