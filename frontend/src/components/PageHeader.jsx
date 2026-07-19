// Consistent page title row with an optional right-aligned action (e.g. + Add).
export default function PageHeader({ title, subtitle, action, onBack }) {
  return (
    <div className="page-header">
      <div className="page-header-text">
        {onBack && (
          <button className="back-btn" onClick={onBack} aria-label="Go back">
            ‹ Back
          </button>
        )}
        <h1>{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {action && <div className="page-header-action">{action}</div>}
    </div>
  );
}
