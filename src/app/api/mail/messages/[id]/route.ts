import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { readMail } from "@/lib/mail";

export const GET = tenantApi<{ params: Promise<{ id: string }> }>(async (_req, me, { params }) => NextResponse.json(await readMail(me, (await params).id)));
