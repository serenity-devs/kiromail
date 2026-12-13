import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

test("the worker expires stale notifications without handing them to SMTP or retrying them", {
  skip: !process.env.CONTACT_HISTORY_TEST_DATABASE_URL,
}, async () => {
  const url = new URL(process.env.CONTACT_HISTORY_TEST_DATABASE_URL!);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/history_test");
  assert.equal(process.env.DATABASE_URL_FILE, undefined);
  process.env.DATABASE_URL = url.toString();
  process.env.MAIL_TRANSPORT = "smtp";
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_PORT = "1";
  const { sql } = await import("../lib/db");
  const { sendTransactionalMessage, acceptTransactionalMessage, retryTransactionalMessage } = await import("../lib/transactional-service");
  const id = randomUUID();
  const email = id + "@example.test";
  const principal = { id, kind: "api_key" as const };
  try {
    await assert.rejects(acceptTransactionalMessage({
      to: { email }, subject: "Match", html: "Match",
      notification: { topic: "match.lineup", expires_at: "2020-01-01T10:00:00Z", unsubscribe_url: "https://example.test/stop" },
    }, id, principal), {code:"notification_expired"});
    await sql`INSERT INTO outbound_messages (id,kind,to_email,from_email,subject,status,notification_expires_at)
      VALUES (${id},'transactional',${email},'service@example.test','Match','queued',now()-interval '10 minutes')`;
    await Promise.all([sendTransactionalMessage(id), sendTransactionalMessage(id)]);
    const [row] = await sql`SELECT status, failure_code, attempt_count FROM outbound_messages WHERE id=${id}`;
    assert.equal(row.status, "failed");
    assert.equal(row.failure_code, "notification_expired");
    assert.equal(row.attempt_count, 0);
    const events = await sql`SELECT id FROM email_events WHERE message_id=${id}`;
    assert.equal(events.length, 1);
    await assert.rejects(retryTransactionalMessage(id, id, principal), {code:"retry_not_allowed"});
  } finally {
    await sql`DELETE FROM email_events WHERE message_id=${id}`;
    await sql`DELETE FROM outbound_messages WHERE id=${id}`;
    await sql.end();
  }
});
