-- Recover identities from existing transactional mail without creating marketing consent.
-- Preserve existing contacts and exclude irreversible privacy/merge suppressions.
WITH recipients AS (
  SELECT lower(m.to_email) AS email,left(max(m.to_name),120) AS name,min(m.created_at) AS first_seen
  FROM outbound_messages m
  WHERE m.kind='transactional' AND m.contact_id IS NULL
    AND m.to_email LIKE '%@%' AND lower(m.to_email) NOT LIKE '%@invalid.local'
    AND NOT EXISTS (SELECT 1 FROM suppressions s WHERE lower(s.email)=lower(m.to_email) AND s.reason IN ('privacy','merged'))
  GROUP BY lower(m.to_email)
)
INSERT INTO contacts(email,first_name,status,source,created_at)
SELECT r.email,r.name,
  CASE WHEN EXISTS (SELECT 1 FROM suppressions s WHERE lower(s.email)=r.email
    AND s.status='active' AND s.scope IN ('transactional','all')) THEN 'blocked' ELSE 'active' END,
  'transactional',r.first_seen
FROM recipients r
ON CONFLICT (lower(email)) DO NOTHING;

UPDATE outbound_messages m SET contact_id=c.id
FROM contacts c
WHERE m.kind='transactional' AND m.contact_id IS NULL AND lower(m.to_email)=lower(c.email)
  AND c.anonymized_at IS NULL AND c.merged_into_contact_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM suppressions s WHERE lower(s.email)=lower(m.to_email) AND s.reason IN ('privacy','merged'));
