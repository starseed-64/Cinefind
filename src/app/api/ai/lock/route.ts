import { NextRequest, NextResponse } from "next/server";
import {
  clearOwnerCookie,
  getPublicAiStatus,
  revokeVaultSessions,
} from "@/lib/ai-vault";

export async function POST(req: NextRequest) {
  try {
    let revokeAll = false;
    try {
      const body = (await req.json()) as { revokeAll?: boolean };
      revokeAll = Boolean(body?.revokeAll);
    } catch {
      // optional body
    }

    if (revokeAll) {
      await revokeVaultSessions();
    }

    const statusBefore = await getPublicAiStatus();
    const res = NextResponse.json({
      status: {
        ...statusBefore,
        unlocked: false,
        canUseAi: statusBefore.configured && !statusBefore.requirePinForAi,
        keyHint: null,
        baseUrl: null,
      },
    });
    clearOwnerCookie(res);
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to lock AI vault";
    if (msg === "OWNER_AUTH_REQUIRED") {
      return NextResponse.json(
        { error: "Unlock first to revoke all active sessions." },
        { status: 401 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
