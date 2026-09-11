import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("transactional identities never create marketing consent, restore opt-outs or duplicate contacts", {skip: !process.env.CONTACT_HISTORY_TEST_DATABASE_URL}, async () => {
  const url=new URL(process.env.CONTACT_HISTORY_TEST_DATABASE_URL!);
  assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && url.pathname==='/history_test');
  process.env.DATABASE_URL=url.toString();
  const {sql}=await import('../lib/db');
  const {ensureTransactionalContact}=await import('../lib/transactional-contacts');
  const {contactList}=await import('../lib/contact-list');
  const prefix=randomUUID();
  const email=(name:string)=>`${name}-${prefix}@example.test`;
  const listId=randomUUID();
  try {
    const ids=await Promise.all(Array.from({length:8},()=>sql.begin(tx=>ensureTransactionalContact(tx,email('new'),'Nombre original'))));
    assert.equal(new Set(ids).size,1);
    const contactId=ids[0];
    await sql.begin(tx=>ensureTransactionalContact(tx,email('NEW'),'Nombre cambiado'));
    const [contact]=await sql`SELECT * FROM contacts WHERE id=${contactId}`;
    assert.equal(contact.first_name,'Nombre original');
    assert.equal(contact.source,'transactional');
    const [before]=await sql`SELECT (SELECT count(*) FROM subscriptions WHERE contact_id=${contactId})::int AS subscriptions,(SELECT count(*) FROM consent_events WHERE contact_id=${contactId})::int AS consents`;
    assert.deepEqual({...before},{subscriptions:0,consents:0});
    await sql`INSERT INTO lists(id,key,name) VALUES(${listId},${listId},'Test marketing')`;
    await sql`INSERT INTO subscriptions(contact_id,list_id,status) VALUES(${contactId},${listId},'unsubscribed')`;
    await sql`INSERT INTO suppressions(email,reason,source,scope) VALUES(${email('new')},'unsubscribe','test','marketing')`;
    await sql.begin(tx=>ensureTransactionalContact(tx,email('new'),'Nuevo nombre'));
    const [subscription]=await sql`SELECT status FROM subscriptions WHERE contact_id=${contactId}`;
    assert.equal(subscription.status,'unsubscribed');
    const [consentCount]=await sql`SELECT count(*)::int AS count FROM consent_events WHERE contact_id=${contactId}`;
    assert.equal(consentCount.count,0);
    await assert.rejects(sql.begin(async tx=>{await ensureTransactionalContact(tx,email('rollback'));throw new Error('rollback');}));
    assert.equal((await sql`SELECT id FROM contacts WHERE email=${email('rollback')}`).length,0);
    await sql`INSERT INTO suppressions(email,reason,source,scope) VALUES(${email('privacy')},'privacy','test','all'),(${email('merged')},'merged','test','all')`;
    await assert.rejects(sql.begin(tx=>ensureTransactionalContact(tx,email('privacy'))));
    for (const name of ['history','privacy','merged']) {
      await sql`INSERT INTO outbound_messages(kind,to_email,from_email,subject,to_name,created_at) VALUES('transactional',${email(name)},'sender@example.test','Histórico','Destinatario','2020-01-01')`;
    }
    const migration=await readFile(new URL('../db/migrations/034_transactional_contacts.sql',import.meta.url),'utf8');
    await sql.begin(tx=>tx.unsafe(migration));
    await sql.begin(tx=>tx.unsafe(migration));
    const old=await sql`SELECT id FROM contacts WHERE email=${email('history')}`;
    assert.equal(old.length,1);
    assert.equal((await sql`SELECT id FROM contacts WHERE email IN (${email('privacy')},${email('merged')})`).length,0);
    const [message]=await sql`SELECT contact_id FROM outbound_messages WHERE to_email=${email('history')}`;
    assert.equal(message.contact_id,old[0].id);
    const [historicalConsent]=await sql`SELECT (SELECT count(*) FROM subscriptions WHERE contact_id=${old[0].id})::int AS subscriptions,(SELECT count(*) FROM consent_events WHERE contact_id=${old[0].id})::int AS consents`;
    assert.deepEqual({...historicalConsent},{subscriptions:0,consents:0});
    await sql`INSERT INTO contacts(email,status,source) SELECT 'page-' || i || '-' || ${prefix} || '@example.test','active','transactional' FROM generate_series(1,510) i`;
    const found=await contactList(email('history'),'no_audiences',null,0);
    assert.equal(found.total,1);assert.equal(found.contacts[0].id,old[0].id);
    const page1=await contactList(prefix,'no_audiences',null,0);
    const page2=await contactList(prefix,'no_audiences',null,50);
    assert.equal(page1.total,511);assert.equal(page1.contacts.length,50);assert.equal(page2.contacts.length,50);
    assert.ok(!page2.contacts.some(c=>page1.contacts.some(p=>p.id===c.id)));
    assert.equal((await contactList(prefix,'active',null,0)).total,0);
    assert.equal((await contactList(prefix,'unsubscribed',listId,0)).total,1);
  } finally {
    await sql`DELETE FROM outbound_messages WHERE to_email LIKE ${'%-'+prefix+'@example.test'}`;
    await sql`DELETE FROM contacts WHERE email LIKE ${'%-'+prefix+'@example.test'}`;
    await sql`DELETE FROM suppressions WHERE email LIKE ${'%-'+prefix+'@example.test'}`;
    await sql`DELETE FROM lists WHERE id=${listId}`;
    await sql.end();
  }
});
