import { NextResponse } from "next/server";
import { getMdblistUserLists } from "@/lib/mdblist";

export async function GET() {
  try {
    const data = await getMdblistUserLists();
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
