"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Clock3, Mail, MousePointerClick, Users } from "lucide-react";
import { apiRequest } from "@/lib/client-api";
import { contactStatusLabel, historyEventLabel, type HistoryChannel, type HistoryResponse } from "@/lib/contact-history";
import styles from "./contact-detail.module.css";

const date = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short" });
const channels: { value: HistoryChannel; label: string }[] = [
  { value: "all", label: "Toda la actividad" }, { value: "transactional", label: "Transaccionales" },
  { value: "campaign", label: "Campañas" }, { value: "subscription", label: "Contacto y suscripciones" },
];

export function ContactDetailView({ contactId }: { contactId: string }) {
  const [channel, setChannel] = useState<HistoryChannel>("all");
  return <div className={styles.detail}>
    <Link href="/contactos" className="button button-secondary"><ArrowLeft size={16} /> Contactos</Link>
    <ContactHistory key={`${contactId}:${channel}`} contactId={contactId} channel={channel} setChannel={setChannel} />
  </div>;
}

function ContactHistory({ contactId, channel, setChannel }: {
  contactId: string; channel: HistoryChannel; setChannel: (channel: HistoryChannel) => void;
}) {
  const [result, setResult] = useState<HistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const baseUrl = `/api/contacts/${contactId}/history?channel=${channel}`;
  useEffect(() => {
    const controller = new AbortController();
    apiRequest<HistoryResponse>(baseUrl, { signal: controller.signal })
      .then(setResult)
      .catch(error => { if (!controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [baseUrl, retry]);
  async function more() {
    if (!result?.next_cursor || loading) return;
    setLoading(true); setError("");
    try {
      const page = await apiRequest<HistoryResponse>(`${baseUrl}&cursor=${encodeURIComponent(result.next_cursor)}`);
      setResult(previous => previous ? { ...page, events: [...previous.events, ...page.events] } : page);
    } catch (error) { setError(error instanceof Error ? error.message : "No se pudo cargar el histórico"); }
    finally { setLoading(false); }
  }
  return <>
    {result && <section className={styles.profile}>
      <div><p className={styles.eyebrow}>Detalle del contacto</p>
        <h1>{`${result.contact.first_name} ${result.contact.last_name}`.trim() || result.contact.email}</h1>
        <p>{result.contact.email}</p>
      </div>
      <dl className={styles.facts}>
        <div><dt>Estado global</dt><dd>{contactStatusLabel(result.contact.status)}</dd></div>
        <div><dt>Alta</dt><dd>{date.format(new Date(result.contact.created_at))}</dd></div>
        <div><dt>Origen</dt><dd>{result.contact.source || "—"}</dd></div>
        {result.contact.phone && <div><dt>Teléfono</dt><dd>{result.contact.phone}</dd></div>}
      </dl>
      <p className={styles.note}>Recibir correos transaccionales no implica consentimiento de marketing. Cada audiencia mantiene su propia suscripción.</p>
      <div className={styles.audiences}>
        {result.contact.subscriptions.map(subscription => <span key={subscription.id}>{subscription.name} · {contactStatusLabel(subscription.status)}</span>)}
        {!result.contact.subscriptions.length && <span>Sin audiencias · Sin suscripción de marketing</span>}
      </div>
    </section>}
    <section className={styles.history} aria-label="Histórico de acciones" aria-busy={loading}>
      <div className={styles.heading}><div><h2>Histórico de acciones</h2><p>Actividad registrada, de más reciente a más antigua.</p></div>
        <label>Mostrar<select value={channel} onChange={event => setChannel(event.target.value as HistoryChannel)}>
          {channels.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select></label>
      </div>
      <p className={styles.note}>Entregado indica aceptación por el servidor de destino. Las aperturas y los clics reflejan el seguimiento registrado.</p>
      {result && <ol className={styles.timeline}>
        {result.events.map(event => {
          const Icon = event.channel === "subscription" ? Users : ["clicked", "click"].includes(event.type) ? MousePointerClick : Mail;
          return <li key={event.id}>
            <span className={styles.icon}><Icon size={18} /></span>
            <div className={styles.event}>
              <div className={styles.eventTitle}><strong>{historyEventLabel(event.type)}</strong>
                <time dateTime={new Date(event.occurred_at).toISOString()}>{date.format(new Date(event.occurred_at))}</time></div>
              {(event.campaign_name || event.list_name || event.subject) && <p>{event.campaign_name ? `Campaña «${event.campaign_name}»` : event.list_name || event.subject}</p>}
              {event.campaign_name && event.subject && <p className={styles.note}>{event.subject}</p>}
              <div className={styles.metadata}>
                <span>{event.type === "contact_created" ? "Contacto" : channels.find(option => option.value === event.channel)?.label}</span>
                {event.is_automated && <span>Actividad automática</span>}
                {event.matched_by_email && <span>Asociado por email</span>}
                {event.link_url && <span>Destino: {event.link_url}</span>}
              </div>
            </div>
          </li>;
        })}
      </ol>}
      {result && !result.events.length && !loading && <p className={styles.empty}>No hay actividad registrada para este filtro.</p>}
      {error && <div role="alert" className="form-error">{error} <button className="button button-secondary" onClick={() => {
        if (result) void more(); else { setError(""); setLoading(true); setRetry(value => value + 1); }
      }}>Reintentar</button></div>}
      {loading && <p role="status" className={styles.empty}><Clock3 size={16} /> Cargando histórico…</p>}
      {result?.next_cursor && !loading && <button className="button button-secondary" onClick={() => void more()}>Cargar actividad anterior</button>}
      {result && !result.next_cursor && result.events.length > 0 && <p className={styles.note}>Fin de la actividad registrada.</p>}
    </section>
  </>;
}
