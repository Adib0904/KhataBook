import { formatMoney } from "./format";

// ---------------------------------------------------------------------------
// WhatsApp reminder — FREE click-to-chat link (no paid API).
//
// The message template lives HERE, in one place, so wording changes never
// require touching any component.
//
// TODO: To switch to the WhatsApp Business Cloud API or Twilio later, replace
//       openWhatsapp() below with an API call to your backend (which holds the
//       provider token) and POST the same `message` string. The template
//       builders (orderReminderMessage / customerReminderMessage) can be
//       reused unchanged — only the delivery mechanism changes.
// ---------------------------------------------------------------------------

// Single source of truth for the per-order reminder wording.
export function orderReminderMessage(customerName, order) {
  const balance = formatMoney(order.balance);
  const total = formatMoney(order.total_amount);
  const received = formatMoney(order.amount_received);
  return (
    `Hi ${customerName}, this is a friendly reminder that ${balance} is pending ` +
    `for your order '${order.description}' (total ${total}, received ${received}). ` +
    `Please pay at your convenience. Thank you!`
  );
}

// Customer-level reminder: total balance + a line per pending order.
export function customerReminderMessage(customer, orders) {
  const pending = orders.filter((o) => o.status === "PENDING");
  const totalBalance = pending.reduce((sum, o) => sum + Number(o.balance || 0), 0);
  const lines = pending
    .map((o) => `- ${o.description}: ${formatMoney(o.balance)} pending`)
    .join("\n");
  return (
    `Hi ${customer.name}, a friendly reminder that you have a total pending ` +
    `balance of ${formatMoney(totalBalance)} across ${pending.length} order(s):\n` +
    `${lines}\n\nPlease pay at your convenience. Thank you!`
  );
}

// Build a https://wa.me/<phone>?text=<encoded> link. Phone must be digits only
// in international format (validated on the backend + the customer form).
export function buildWhatsappLink(phone, message) {
  const digits = String(phone || "").replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

// Open WhatsApp (app on mobile, web on desktop) with the message pre-filled.
export function openWhatsapp(phone, message) {
  window.open(buildWhatsappLink(phone, message), "_blank", "noopener,noreferrer");
}
