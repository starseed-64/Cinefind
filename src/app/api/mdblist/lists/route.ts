import { NextResponse } from "next/server";
import { getMdblistUserLists } from "@/lib/mdblist";
import { getUserMdblistApiKey } from "@/lib/supabase";
import { getCurrentUser } from "@/lib/supabase-auth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const apiKey = await getUserMdblistApiKey(user.id);
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Add your personal MDBList API key in Nuvio & Stremio Setup to sync lists.",
        },
        { status: 400 }
      );
    }
    const data = await getMdblistUserLists(apiKey);
    return NextResponse.json(data);
  } catch (err) {
    console.error("MDBList fetch error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to load MDBList lists",
      },
      { status: 500 }
    );
  }
}
