-- NULL preserves the delivery policy for normal transactional messages.
ALTER TABLE outbound_messages ADD COLUMN IF NOT EXISTS notification_expires_at timestamptz;
