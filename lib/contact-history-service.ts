import { sql } from "./db";
import { historyLinkHost, type HistoryChannel, type HistoryEvent } from "./contact-history";

export function decodeHistoryCursor(value: string | null): { at: string; id: string } | null {
  if (!value) return null;
  if (value.length > 512) throw new Error("Cursor inválido");
  try {
    const cursor = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (typeof cursor.at !== "string" || !/^\d{4}-\d{2}-\d{2}[ T]/.test(cursor.at) ||
      !Number.isFinite(Date.parse(cursor.at)) || typeof cursor.id !== "string" ||
      !/^(email|consent|contact|message):[0-9a-f-]{36}$/.test(cursor.id)) throw new Error();
    return { at: cursor.at, id: cursor.id };
  } catch { throw new Error("Cursor inválido"); }
}

export async function contactHistory(contactId: string, channel: HistoryChannel, cursor: ReturnType<typeof decodeHistoryCursor>) {
  const [contact] = await sql`SELECT id,email,first_name,last_name,status,source,created_at,phone,
    anonymized_at,merged_into_contact_id FROM contacts WHERE id=${contactId}`;
  if (!contact) return { error: "Suscriptor no encontrado", status: 404 } as const;
  if (contact.anonymized_at || contact.merged_into_contact_id)
    return { error: "Este contacto fue anonimizado o fusionado", status: 410 } as const;
  // Cast cursor timestamps through text so the driver preserves PostgreSQL microseconds.
  const [subscriptions, events] = await Promise.all([
    sql`SELECT s.id,l.name,s.status FROM subscriptions s JOIN lists l ON l.id=s.list_id
      WHERE s.contact_id=${contactId} ORDER BY l.name,s.id`,
    sql<HistoryEvent[]>`
      WITH related_contacts AS (
        SELECT ${contactId}::uuid AS id UNION
        SELECT source_contact_id FROM contact_merges WHERE survivor_contact_id=${contactId}
      ), messages AS MATERIALIZED (
        SELECT m.id,m.kind,m.campaign_id,m.subject,m.created_at, false AS matched_by_email FROM outbound_messages m
        WHERE m.contact_id IN (SELECT id FROM related_contacts)
        UNION ALL
        SELECT m.id,m.kind,m.campaign_id,m.subject,m.created_at, true AS matched_by_email FROM outbound_messages m
        WHERE m.contact_id IS NULL AND lower(m.to_email)=lower(${contact.email})
      ), related_events AS (
        SELECT e.id FROM email_events e WHERE e.message_id IN (SELECT id FROM messages)
        UNION
        SELECT e.id FROM email_events e WHERE e.contact_id IN (SELECT id FROM related_contacts)
      ), history AS (
        SELECT 'email:' || e.id AS id,e.occurred_at,
          CASE WHEN COALESCE(e.campaign_id,m.campaign_id) IS NOT NULL THEN 'campaign' ELSE 'transactional' END AS channel,
          e.type,m.subject,c.name AS campaign_name,NULL::text AS list_name,e.source,e.is_automated,
          e.link_url,COALESCE(m.matched_by_email,false) AS matched_by_email
        FROM related_events related JOIN email_events e ON e.id=related.id
        LEFT JOIN messages m ON m.id=e.message_id
        LEFT JOIN campaigns c ON c.id=COALESCE(e.campaign_id,m.campaign_id)
        UNION ALL
        SELECT 'message:' || m.id,m.created_at,m.kind,'message_created',m.subject,c.name,NULL::text,
          'registro',false,NULL::text,m.matched_by_email FROM messages m
        LEFT JOIN campaigns c ON c.id=m.campaign_id
        WHERE NOT EXISTS (SELECT 1 FROM email_events e WHERE e.message_id=m.id)
        UNION ALL
        SELECT 'consent:' || e.id,e.occurred_at,'subscription',e.action,NULL::text,NULL::text,l.name,
          e.source,false,NULL::text,false FROM consent_events e
        LEFT JOIN lists l ON l.id=e.list_id WHERE e.contact_id IN (SELECT id FROM related_contacts)
        UNION ALL
        SELECT 'contact:' || id,created_at,'subscription','contact_created',NULL::text,NULL::text,NULL::text,
          source,false,NULL::text,false FROM contacts WHERE id=${contactId}
      )
      SELECT id,occurred_at::text,channel,type,subject,campaign_name,list_name,source,is_automated,link_url,matched_by_email
      FROM history WHERE (${channel}='all' OR channel=${channel})
        AND (${cursor?.at ?? null}::text::timestamptz IS NULL OR (occurred_at,id) < (${cursor?.at ?? null}::text::timestamptz,${cursor?.id ?? null}::text))
      ORDER BY history.occurred_at DESC,history.id DESC LIMIT 51
    `,
  ]);
  const page = events.slice(0,50);
  const last = page.at(-1);
  const nextCursor = events.length > 50 && last
    ? Buffer.from(JSON.stringify({ at: last.occurred_at, id: last.id })).toString("base64url") : null;
  // Avoid sending reset tokens or other credentials to the browser.
  return { contact: { id: contact.id, email: contact.email, first_name: contact.first_name,
    last_name: contact.last_name, status: contact.status, source: contact.source,
    created_at: contact.created_at, phone: contact.phone, subscriptions },
    events: page.map(event => ({ ...event, link_url: historyLinkHost(event.link_url) })), next_cursor: nextCursor };
}
