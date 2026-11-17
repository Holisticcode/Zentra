import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { listMail } from "@/lib/mail";

export const GET = tenantApi(async (req, me) => NextResponse.json(await listMail(me, Object.fromEntries(req.nextUrl.searchParams))));
