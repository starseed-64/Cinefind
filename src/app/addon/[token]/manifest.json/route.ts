import { NextRequest, NextResponse } from "next/server";
import { getAppSettings, listMovieLists } from "@/lib/supabase";
import type { StremioCatalog, StremioManifest } from "@/lib/types";

const CORS_HEADERS: HeadersInit = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store, max-age=0",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;

  try {
    const settings = await getAppSettings();
    if (token !== settings.addonToken) {
      return NextResponse.json(
        { error: "Invalid addon token" },
        { status: 404, headers: CORS_HEADERS }
      );
    }

    const activeLists = await listMovieLists({ activeOnly: true });
    const catalogs: StremioCatalog[] = [];

    if (activeLists.length > 0) {
      catalogs.push({
        type: "movie",
        id: "latest",
        name: "Latest Curated List",
        extra: [{ name: "skip", isRequired: false }],
      });
    }

    for (const list of activeLists) {
      catalogs.push({
        type: "movie",
        id: `list-${list.slug}`,
        name: list.title,
        extra: [{ name: "skip", isRequired: false }],
      });
    }

    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    const proto = req.headers.get("x-forwarded-proto") || "https";
    const origin = host ? `${proto}://${host}` : req.nextUrl.origin;

    const manifest: StremioManifest = {
      id: `com.cinephind.${settings.addonToken.slice(0, 10)}`,
      version: `1.0.${settings.manifestVersion}`,
      name: settings.addonName || "Cinephind Lists",
      description:
        "AI-curated movie lists from Cinephind, synced live to Nuvio Player.",
      logo: `${origin}/cinephind-logo.png`,
      resources: ["catalog"],
      types: ["movie"],
      idPrefixes: ["tt"],
      catalogs,
      behaviorHints: {
        adult: false,
        p2p: false,
        configurable: false,
        configurationRequired: false,
      },
    };

    return NextResponse.json(manifest, { headers: CORS_HEADERS });
  } catch (err) {
    console.error("Manifest error:", err);
    return NextResponse.json(
      { error: "Failed to build addon manifest" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
