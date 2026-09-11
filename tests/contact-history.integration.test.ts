import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

// Run only against a dedicated, migrated test database; never the app database.
test("PostgreSQL subscriber history: attribution, filters, pagination and privacy", { skip: !process.env.CONTACT_HISTORY_TEST_DATABASE_URL }, async () => {
  const url = new URL(process.env.CONTACT_HISTORY_TEST_DATABASE_URL!);
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname) && url.pathname === "/history_test");
  process.env.DATABASE_URL = url.toString();
  const { sql } = await import("../lib/db");
  const { contactHistory, decodeHistoryCursor } = await import("../lib/contact-history-service");
  const contactId = randomUUID(), otherId = randomUUID(), mergedId = randomUUID(), listId = randomUUID(), campaignId = randomUUID();
  const messageIds = Array.from({ length: 5 }, () => randomUUID());
  const email = `${contactId}@example.test`;
  try {
    await sql`INSERT INTO contacts(id,email,status) VALUES (${contactId},${email},'active'),(${otherId},${otherId + '@example.test'},'active'),(${mergedId},${mergedId + '@example.test'},'active')`;
    await sql`UPDATE contacts SET merged_into_contact_id=${contactId} WHERE id=${mergedId}`;
    await sql`INSERT INTO contact_merges(source_contact_id,survivor_contact_id,source_email_hash,field_strategy,reason) VALUES(${mergedId},${contactId},'test','target','test')`;
    await sql`INSERT INTO lists(id,key,name) VALUES(${listId},${listId},'Audiencia de prueba')`;
    await sql`INSERT INTO consent_events(contact_id,list_id,action,source) VALUES(${contactId},${listId},'subscribed','test')`;
    await sql`INSERT INTO campaigns(id,name,subject,from_name,from_email) VALUES(${campaignId},'Campaña de prueba','Asunto campaña','Test','sender@example.test')`;
    for (let i = 0; i < messageIds.length; i++) {
      await sql`INSERT INTO outbound_messages(id,kind,contact_id,campaign_id,to_email,from_email,subject)
        VALUES(${messageIds[i]},${i === 0 ? 'campaign' : 'transactional'},${[contactId,null,otherId,mergedId,contactId][i]},${i === 0 ? campaignId : null},${i === 1 ? email.toUpperCase() : email},'sender@example.test',${['Campaña','Contraseña','Otro contacto','Fusionado','Sin eventos'][i]})`;
    }
    // Same timestamps plus sub-millisecond differences exercise cursor boundaries.
    await sql`INSERT INTO email_events(event_key,message_id,contact_id,type,source,occurred_at)
      SELECT ${contactId} || ':' || i,${messageIds[0]},${contactId},'delivered','test',
        '2026-09-11 12:00:00+00'::timestamptz + (i / 2) * interval '1 microsecond' FROM generate_series(1,65) i`;
    await sql`INSERT INTO email_events(event_key,message_id,type,source,link_url,is_automated)
      VALUES(${contactId + ':click'},${messageIds[1]},'clicked','test','https://example.test/reset/secret?token=secret',true),
      (${contactId + ':other'},${messageIds[2]},'sent','test',NULL,false),
      (${contactId + ':merged'},${messageIds[3]},'sent','test',NULL,false)`;
    const all = [];
    let cursor = null;
    do {
      const page = await contactHistory(contactId,'all',decodeHistoryCursor(cursor));
      assert.ok(!('error' in page));
      all.push(...page.events);
      cursor = page.next_cursor;
    } while (cursor);
    assert.equal(all.length,70); // 65 deliveries, click, merged send, message fallback, consent and contact.
    assert.equal(new Set(all.map(event => event.id)).size,70);
    assert.ok(!all.some(event => event.subject === 'Otro contacto'));
    const click = all.find(event => event.type === 'clicked')!;
    assert.equal(click.matched_by_email,true);
    assert.equal(click.is_automated,true);
    assert.equal(click.link_url,'example.test');
    assert.ok(all.some(event => event.subject === 'Fusionado'));
    assert.ok(all.some(event => event.type === 'message_created'));
    const filtered = await contactHistory(contactId,'transactional',null);
    assert.ok(!('error' in filtered)); assert.equal(filtered.events.length,3);
    const campaign = await contactHistory(contactId,'campaign',null);
    assert.ok(!('error' in campaign)); assert.equal(campaign.events.length,50);
    assert.ok(campaign.events.every(event => event.campaign_name === 'Campaña de prueba'));
    const subscriptions = await contactHistory(contactId,'subscription',null);
    assert.ok(!('error' in subscriptions)); assert.equal(subscriptions.events.length,2);
    assert.equal((await contactHistory(mergedId,'all',null)).status,410);
    await sql`UPDATE contacts SET anonymized_at=now() WHERE id=${contactId}`;
    assert.equal((await contactHistory(contactId,'all',null)).status,410);
    assert.equal((await contactHistory(randomUUID(),'all',null)).status,404);
  } finally {
    await sql`DELETE FROM outbound_messages WHERE id=ANY(${messageIds}::uuid[])`;
    await sql`DELETE FROM contacts WHERE id=ANY(${[contactId,otherId,mergedId]}::uuid[])`;
    await sql`DELETE FROM lists WHERE id=${listId}`;
    await sql`DELETE FROM campaigns WHERE id=${campaignId}`;
    await sql.end();
  }
});
