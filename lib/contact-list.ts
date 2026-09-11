import { sql } from "./db";

export async function contactList(query: string, status: string, listId: string | null, offset: number) {
  const filter = sql`c.merged_into_contact_id IS NULL AND c.anonymized_at IS NULL
    AND (${query}='' OR strpos(lower(concat_ws(' ',c.first_name,c.last_name,c.email,c.custom_fields->>'city',c.custom_fields->>'country')),lower(${query}))>0)
    AND (${status}='all'
      OR (${status}='active' AND c.status='active' AND EXISTS(SELECT 1 FROM subscriptions s WHERE s.contact_id=c.id AND s.status='active'))
      OR (${status}='no_audiences' AND NOT EXISTS(SELECT 1 FROM subscriptions s WHERE s.contact_id=c.id))
      OR (${status}='no_active_subscription' AND NOT EXISTS(SELECT 1 FROM subscriptions s WHERE s.contact_id=c.id AND s.status='active'))
      OR (${status}='unsubscribed' AND EXISTS(SELECT 1 FROM subscriptions s WHERE s.contact_id=c.id AND s.status='unsubscribed'))
      OR (${status} IN ('bounced','complained','blocked') AND c.status=${status}))
    AND (${listId}::uuid IS NULL OR EXISTS(SELECT 1 FROM subscriptions s WHERE s.contact_id=c.id AND s.list_id=${listId}::uuid))`;
  const [[count], rows] = await Promise.all([
    sql`SELECT count(*)::int AS total FROM contacts c WHERE ${filter}`,
    sql`SELECT c.*,
      COALESCE((SELECT json_agg(json_build_object('id',l.id,'name',l.name,'color',l.color,'subscription_id',s.id,'status',s.status,
        'subscribed_at',s.subscribed_at,'unsubscribed_at',s.unsubscribed_at,'custom_values',s.custom_values) ORDER BY l.name)
        FROM subscriptions s JOIN lists l ON l.id=s.list_id WHERE s.contact_id=c.id),'[]') AS lists,
      COALESCE((SELECT json_agg(json_build_object('id',t.id,'name',t.name,'color',t.color) ORDER BY t.name)
        FROM contact_tags ct JOIN tags t ON t.id=ct.tag_id WHERE ct.contact_id=c.id),'[]') AS tags
      FROM contacts c WHERE ${filter} ORDER BY c.created_at DESC,c.id DESC LIMIT 50 OFFSET ${offset}`,
  ]);
  return { contacts: rows, total: count.total };
}
