import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { getTask, myRunningTimer, startTimer, stopTimer } from "@/lib/tasks";

export const POST = tenantApi<{ params: Promise<{ id: string }> }>(async (req, me, { params }) => {
  const { id } = await params;
  const { action } = await req.json();
  if (action === "start") await startTimer(me, id);
  else if (me.id) await stopTimer(me.id, id);
  return NextResponse.json({ ...(await getTask(me, id)), myTimer: me.id ? await myRunningTimer(me.id) : null });
});
