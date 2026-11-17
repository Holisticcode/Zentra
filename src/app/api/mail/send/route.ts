import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { sendFromMailbox } from "@/lib/mail";

export const POST = tenantApi(async (req, me) => NextResponse.json(await sendFromMailbox(me, await req.json())));
