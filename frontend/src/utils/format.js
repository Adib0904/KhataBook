// Money is always shown as "Rs" with exactly 2 decimals and thousands grouping.
export function formatMoney(value) {
  const num = Number(value || 0);
  return (
    "Rs " +
    num.toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

// Compact number for chart axes (12000 -> "12K").
export function compactMoney(value) {
  const num = Number(value || 0);
  if (Math.abs(num) >= 1000) return "Rs " + (num / 1000).toFixed(1).replace(/\.0$/, "") + "K";
  return "Rs " + num;
}

export function formatDate(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

// Today's date as YYYY-MM-DD (for <input type="date"> defaults).
export function todayISO() {
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
}
