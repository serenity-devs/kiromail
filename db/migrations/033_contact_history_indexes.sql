-- Existing message/email and consent indexes cover the remaining history branches.
CREATE INDEX IF NOT EXISTS outbound_messages_contact_time_idx
  ON outbound_messages (contact_id, created_at DESC) WHERE contact_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS email_events_contact_time_idx
  ON email_events (contact_id, occurred_at DESC) WHERE contact_id IS NOT NULL;
