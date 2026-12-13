import { z } from "zod";
import { headerText } from "./validation";

export const notificationSchema = z.strictObject({
  to: z.strictObject({ email: z.email() }),
  subject: headerText(1, 200),
  html: z.string().min(1),
  text: z.string().min(1).max(100_000),
  notification: z.strictObject({
    topic: z.string().regex(/^[a-z][a-z0-9._-]{0,63}$/),
    expires_at: z.iso.datetime({ offset: true }),
    unsubscribe_url: z.url({ protocol: /^https$/ }).max(800).refine(value => {
      if (!/^https:\/\/[^\s<>\\#]+$/.test(value)) return false;
      const url = new URL(value);
      return !url.username && !url.password;
    }),
  }),
});

export type NotificationOptions = z.infer<typeof notificationSchema>["notification"];

export function notificationExpired(expiry: string | Date | null, now = Date.now()) {
  return expiry != null && !(new Date(expiry).getTime() > now);
}
