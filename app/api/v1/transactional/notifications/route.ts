import { NextResponse } from "next/server";
import { authenticateApiRequest } from "@/lib/api-auth";
import { notificationSchema } from "@/lib/notification";
import { acceptTransactionalMessage, TransactionalError } from "@/lib/transactional-service";

// Separate route so an older API cannot silently strip expiry or opt-out controls.
export async function POST(request: Request) {
  const principal = await authenticateApiRequest(request, "transactional:send", false);
  if (!principal) return NextResponse.json({ error: { code: "unauthorized" } }, { status: 401 });
  const result = notificationSchema.safeParse(await request.json().catch(() => null));
  if (!result.success) return NextResponse.json({ error: { code: "validation_error" } }, { status: 422 });
  try {
    const { message, duplicate } = await acceptTransactionalMessage({
      ...result.data,
      metadata: { notification_topic: result.data.notification.topic },
      track_opens: false,
      track_clicks: false,
    }, request.headers.get("idempotency-key") ?? "", principal);
    return NextResponse.json({ id: message.id, status: message.status, duplicate }, { status: 202 });
  } catch (error) {
    if (error instanceof TransactionalError) {
      return NextResponse.json({ error: { code: error.code } }, { status: error.status });
    }
    return NextResponse.json({ error: { code: "internal_error" } }, { status: 500 });
  }
}
