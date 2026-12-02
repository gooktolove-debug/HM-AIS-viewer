import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

const jsonHeaders = {
  ...corsHeaders,
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "GET") {
    return jsonResponse({ error: "Method not allowed. Use GET." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
      return jsonResponse({ error: "Server configuration error." }, 500);
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const url = new URL(req.url);
    const requestedMinutes = Number(url.searchParams.get("minutes") ?? "30");
    const minutes = Number.isFinite(requestedMinutes)
      ? Math.min(Math.max(Math.trunc(requestedMinutes), 1), 360)
      : 30;
    const cutoff = new Date(Date.now() - minutes * 60_000).toISOString();

    const { data, error } = await supabase
      .from("ais_latest")
      .select(
        "mmsi, lat, lon, sog, cog, heading, name, callsign, ship_type, loa, breadth, draft, received_at, updated_at",
      )
      .not("lat", "is", null)
      .not("lon", "is", null)
      .gte("received_at", cutoff)
      .order("received_at", { ascending: false })
      .limit(5000);

    if (error) {
      console.error("ais_latest query failed:", error);
      return jsonResponse({ error: "Failed to load AIS positions." }, 500);
    }

    return jsonResponse({
      vessels: data ?? [],
      count: data?.length ?? 0,
      freshness_minutes: minutes,
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Unhandled ais-latest error:", error);
    return jsonResponse({ error: "Unexpected server error." }, 500);
  }
});
