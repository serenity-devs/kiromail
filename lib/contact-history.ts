export type HistoryChannel = "all" | "transactional" | "campaign" | "subscription";
export type HistoryEvent = {
  id: string; occurred_at: string; channel: Exclude<HistoryChannel, "all">;
  type: string; subject: string | null; campaign_name: string | null;
  list_name: string | null; source: string; is_automated: boolean;
  link_url: string | null; matched_by_email: boolean;
};
export type ContactDetail = {
  id: string; email: string; first_name: string; last_name: string;
  status: string; source: string; created_at: string; phone: string;
  subscriptions: { id: string; name: string; status: string }[];
};
export type HistoryResponse = {
  contact: ContactDetail; events: HistoryEvent[]; next_cursor: string | null;
};

const labels: Record<string, string> = {
  contact_created: "Alta del contacto", message_created: "Correo registrado",
  accepted: "Correo aceptado", queued: "Correo en cola", sent: "Correo enviado",
  delivered: "Correo entregado", opened: "Apertura registrada", open: "Apertura registrada",
  clicked: "Clic registrado", click: "Clic registrado", bounced: "Correo rebotado",
  complained: "Marcado como spam", rejected: "Correo rechazado", failed: "Envío fallido",
  delivery_delayed: "Entrega retrasada", send_attempted: "Intento de envío",
  retry_queued: "Reintento en cola", cancelled: "Envío cancelado",
  subscribed: "Alta en audiencia", confirmed: "Suscripción confirmada",
  unsubscribed: "Baja de suscripción", resubscribed: "Suscripción reactivada",
  consent_updated: "Consentimiento actualizado", archived: "Suscripción archivada",
};
export function historyEventLabel(type: string) { return labels[type] ?? type; }
export function contactStatusLabel(status: string) {
  return ({ active: "Activo", pending: "Pendiente", unsubscribed: "Baja", archived: "Archivado",
    bounced: "Rebote", complained: "Queja", blocked: "Bloqueado" } as Record<string, string>)[status] ?? status;
}
// Password/reset URLs may contain credentials in the path as well as the query.
// Show only the destination host; never render a working reset link in history.
export function historyLinkHost(value: string | null) {
  if (!value) return null;
  try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? url.host : null; }
  catch { return null; }
}
