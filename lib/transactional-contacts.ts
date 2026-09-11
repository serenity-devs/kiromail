import type { TransactionSql } from "postgres";

export class TransactionalContactError extends Error {}

// This only establishes identity. Audience membership and consent are never inferred.
export async function ensureTransactionalContact(tx: TransactionSql, email: string, name = "") {
  const normalized = email.trim().toLowerCase();
  const assertAllowed = async () => {
    const [suppression] = await tx`SELECT id FROM suppressions WHERE lower(email)=${normalized}
      AND ((scope IN ('transactional','all') AND status='active') OR reason IN ('privacy','merged')) LIMIT 1`;
    if (suppression) throw new TransactionalContactError("Destinatario suprimido o protegido por privacidad");
  };
  await assertAllowed();
  await tx`INSERT INTO contacts(email,first_name,status,source)
    VALUES(${normalized},${name.trim().slice(0,120)},'active','transactional')
    ON CONFLICT (lower(email)) DO NOTHING`;
  // A separate statement sees a concurrently-created row; locking also coordinates anonymization.
  const [contact] = await tx<{id:string}[]>`SELECT id FROM contacts WHERE lower(email)=${normalized}
    AND anonymized_at IS NULL AND merged_into_contact_id IS NULL FOR UPDATE`;
  if (!contact) throw new TransactionalContactError("Contacto anonimizado o fusionado");
  await assertAllowed();
  return contact.id;
}
