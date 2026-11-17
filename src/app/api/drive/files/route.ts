import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { listDrive } from "@/lib/drive";

export const GET = tenantApi(async (req) => NextResponse.json(await listDrive(req.nextUrl.searchParams.get("folder") ?? undefined)));
