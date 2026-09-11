import assert from "node:assert/strict";
import test from "node:test";
import { historyEventLabel, historyLinkHost } from "../lib/contact-history";
import { decodeHistoryCursor } from "../lib/contact-history-service";
import { panelSectionFromPathname } from "../lib/panel-navigation";

test("subscriber deep links preserve the contacts section", () => {
  assert.equal(panelSectionFromPathname("/suscriptores/11111111-1111-4111-8111-111111111111"), "contacts");
  assert.equal(panelSectionFromPathname("/suscriptores/invalid"), null);
});
test("history distinguishes sending, delivery and clicks without claiming password changes", () => {
  assert.equal(historyEventLabel("sent"), "Correo enviado");
  assert.equal(historyEventLabel("delivered"), "Correo entregado");
  assert.equal(historyEventLabel("clicked"), "Clic registrado");
});
test("history links never disclose reset tokens, userinfo, paths or query strings", () => {
  assert.equal(historyLinkHost("https://user:secret@example.com/reset/private-token?token=secret#secret"), "example.com");
  assert.equal(historyLinkHost("javascript:alert(1)"), null);
  assert.equal(historyLinkHost("invalid"), null);
});
test("cursor validation preserves PostgreSQL microseconds and rejects invalid input", () => {
  const cursor = { at: "2026-09-11 12:00:00.123456+00", id: "email:11111111-1111-4111-8111-111111111111" };
  assert.deepEqual(decodeHistoryCursor(Buffer.from(JSON.stringify(cursor)).toString("base64url")), cursor);
  assert.throws(() => decodeHistoryCursor("invalid"));
  assert.throws(() => decodeHistoryCursor("a".repeat(513)));
  assert.equal(decodeHistoryCursor(null), null);
});
