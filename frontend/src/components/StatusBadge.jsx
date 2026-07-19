// PAID = green, PENDING = amber/red. Used across orders + lists.
export default function StatusBadge({ status }) {
  const paid = status === "PAID";
  return (
    <span className={`badge ${paid ? "badge--paid" : "badge--pending"}`}>
      {paid ? "PAID" : "PENDING"}
    </span>
  );
}
