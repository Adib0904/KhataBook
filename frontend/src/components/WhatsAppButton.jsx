import { openWhatsapp } from "../utils/whatsapp";

// Opens WhatsApp with a pre-filled reminder. Pass the phone + a message string
// built by the template helpers in utils/whatsapp.js.
export default function WhatsAppButton({ phone, message, label = "Send WhatsApp reminder", small }) {
  return (
    <button
      className={`btn btn--whatsapp ${small ? "btn--sm" : ""}`}
      onClick={(e) => {
        e.stopPropagation();
        openWhatsapp(phone, message);
      }}
    >
      <span aria-hidden="true">💬</span> {label}
    </button>
  );
}
