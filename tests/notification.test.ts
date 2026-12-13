import test from "node:test";
import assert from "node:assert/strict";
import { notificationExpired, notificationSchema } from "../lib/notification";
import { buildTransactionalMime } from "../lib/transactional-mime";

const notification = {
  topic: "match.reminder", expires_at: "2030-01-02T00:00:00Z",
  unsubscribe_url: "https://valuestats.test/stop/opaque",
};
const input = { to: { email: "reader@example.test" }, subject: "Partido", html: "<b>Hola</b>", text: "Hola", notification };

test("requested notifications require a topic, absolute deadline and safe HTTPS opt-out", () => {
  assert.ok(notificationSchema.safeParse(input).success);
  for (const unsubscribe_url of ["http://localhost", "https://x.test/\r\nTo:other", "https://a@x.test", "https://x.test/>,<mailto:a"]) {
    assert.equal(notificationSchema.safeParse({ ...input, notification: { ...notification, unsubscribe_url } }).success, false);
  }
  for (const extra of [{track_clicks:true}, {track_opens:true}, {notification:null}, {notification:{...notification,expires_at:"2030-01-01"}}]) {
    assert.equal(notificationSchema.safeParse({...input,...extra}).success, false);
  }
});

test("expiry is inclusive, invalid values fail closed, ordinary mail has no deadline", () => {
  const now = Date.parse(notification.expires_at);
  assert.equal(notificationExpired(notification.expires_at, now-1), false);
  assert.equal(notificationExpired(new Date(now), now), true);
  assert.equal(notificationExpired("invalid", now), true);
  assert.equal(notificationExpired(null, now), false);
});

test("only requested notifications get one-click headers", async () => {
  const mime = { ...input, messageId: "test", acceptedAt: new Date(), from: { email:"sender@example.test" } };
  const rendered = (await buildTransactionalMime({...mime, unsubscribeUrl: notification.unsubscribe_url})).toString().replace(/\r\n[ \t]+/g," ");
  assert.ok(rendered.includes("List-Unsubscribe: <" + notification.unsubscribe_url + ">"));
  assert.match(rendered, /List-Unsubscribe-Post: List-Unsubscribe=One-Click/i);
  assert.doesNotMatch((await buildTransactionalMime(mime)).toString(), /List-Unsubscribe/i);
});
