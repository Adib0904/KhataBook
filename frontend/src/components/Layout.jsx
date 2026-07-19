import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

// Nav items; Users is admin-only and filtered out for STAFF.
const NAV = [
  { to: "/", label: "Dashboard", icon: "📊", end: true },
  { to: "/customers", label: "Customers", icon: "👥" },
  { to: "/orders", label: "Orders", icon: "🧾" },
  { to: "/users", label: "Users", icon: "🔐", adminOnly: true },
];

export default function Layout({ children }) {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const items = NAV.filter((n) => !n.adminOnly || isAdmin);

  async function handleLogout() {
    await logout();
    navigate("/login");
  }

  return (
    <div className="app-shell">
      {/* Desktop sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">₹</span>
          <span className="brand-name">Credit Ledger</span>
        </div>
        <nav className="side-nav">
          {items.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="side-link">
              <span className="nav-icon" aria-hidden="true">{n.icon}</span>
              <span>{n.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="user-chip">
            <span className="user-avatar">{(user?.username || "?")[0].toUpperCase()}</span>
            <span className="user-meta">
              <strong>{user?.username}</strong>
              <small>{user?.role}</small>
            </span>
          </div>
          <button className="btn btn--ghost btn--block" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </aside>

      <div className="app-main">
        {/* Mobile top bar */}
        <header className="topbar">
          <span className="brand-name">Credit Ledger</span>
          <button className="icon-btn" aria-label="Log out" onClick={handleLogout}>
            ⏻
          </button>
        </header>

        <main className="content">{children}</main>
      </div>

      {/* Mobile bottom navigation */}
      <nav className="bottom-nav">
        {items.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className="bottom-link">
            <span className="nav-icon" aria-hidden="true">{n.icon}</span>
            <span className="bottom-label">{n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
