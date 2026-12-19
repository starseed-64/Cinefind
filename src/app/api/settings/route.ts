import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/supabase-auth";
import { getUserSettings, updateUserSettings } from "@/lib/supabase";

const PatchSettingsSchema = z.object({
  addonName: z.string().min(1).max(64).optional(),
  useRpdbPosters: z.boolean().optional(),
  mdblistApiKey: z.string().max(300).nullable().optional(),
  rpdbApiKey: z.string().max(300).nullable().optional(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const settings = await getUserSettings(user.id, user.email);
    return NextResponse.json({ settings });
  } catch (err) {
    console.error("Get settings error:", err);
    return NextResponse.json(
      { error: "Failed to load settings" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await req.json();
    const parsed = PatchSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid settings payload" },
        { status: 400 }
      );
    }

    const settings = await updateUserSettings(user.id, parsed.data, user.email);
    return NextResponse.json({ settings });
  } catch (err) {
    console.error("Update settings error:", err);
    return NextResponse.json(
      { error: "Failed to update settings" },
      { status: 500 }
    );
  }
}
