import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { teamBoard } from "@/lib/teamboard";

export const GET = tenantApi(async (_req, me) => NextResponse.json(await teamBoard(me)));
