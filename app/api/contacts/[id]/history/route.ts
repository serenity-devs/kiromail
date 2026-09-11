import { NextResponse } from "next/server";
import { getCurrentSession, roleAllows } from "@/lib/auth";
import { contactHistory, decodeHistoryCursor } from "@/lib/contact-history-service";
import type { HistoryChannel } from "@/lib/contact-history";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getCurrentSession();
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!roleAllows(session.user.role,"contacts:read") || !roleAllows(session.user.role,"transactional:read"))
    return NextResponse.json({ error: "Sin permisos para consultar este histórico" }, { status: 403 });
  const { id } = await context.params;
  const params = new URL(request.url).searchParams;
  const channel = params.get("channel") ?? "all";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ||
    !["all","transactional","campaign","subscription"].includes(channel))
    return NextResponse.json({ error: "Consulta inválida" }, { status: 400 });
  let cursor;
  try { cursor = decodeHistoryCursor(params.get("cursor")); }
  catch { return NextResponse.json({ error: "Cursor inválido" }, { status: 400 }); }
  const result = await contactHistory(id,channel as HistoryChannel,cursor);
  return NextResponse.json(result, { status: "error" in result ? result.status : 200, headers: { "Cache-Control": "no-store" } });
}
