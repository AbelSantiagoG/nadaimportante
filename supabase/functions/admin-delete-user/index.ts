// Setup type definitions for built-in Supabase Runtime APIs
import "@supabase/functions-js/edge-runtime.d.ts";

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    },
  });
}

function getJwtFromAuthHeader(authHeader: string | null) {
  if (!authHeader) return null;
  if (authHeader.toLowerCase().startsWith("bearer ")) return authHeader.slice(7).trim();
  return authHeader.trim();
}

Deno.serve(async (req) => {
  try {
    if (req.method === "OPTIONS") return json({ ok: true }, 200);

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
    const SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY");

    if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SERVICE_ROLE_KEY) {
      return json(
        { ok: false, message: "Missing env. Need SUPABASE_URL, SUPABASE_ANON_KEY and SERVICE_ROLE_KEY" },
        500
      );
    }

    const jwt = getJwtFromAuthHeader(req.headers.get("Authorization"));
    if (!jwt) return json({ ok: false, message: "Missing Authorization header" }, 401);

    const supabaseAuth = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    });

    const { data: claimsData, error: claimsErr } = await supabaseAuth.auth.getClaims(jwt);
    if (claimsErr || !claimsData?.claims?.sub) {
      const msg = claimsErr?.message ?? "Invalid JWT";
      return json({ ok: false, message: msg }, 401);
    }

    const { data: isAdmin, error: roleErr } = await supabaseAuth.rpc("has_perm_role", { role_key: "admin" });
    if (roleErr) return json({ ok: false, message: `Role check error: ${roleErr.message}` }, 500);
    if (isAdmin !== true) return json({ ok: false, message: "Forbidden (admin only)" }, 403);

    const body = await req.json().catch(() => null) as null | { user_id?: string };
    const userId = (body?.user_id ?? "").trim();
    if (!userId) return json({ ok: false, message: "user_id required" }, 400);

    const supabaseAdmin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Borrar roles y perfil antes de borrar el usuario en Auth
    await supabaseAdmin.from("user_permission_roles").delete().eq("user_id", userId);
    await supabaseAdmin.from("profiles").delete().eq("id", userId);

    const { error: deleteErr } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (deleteErr) {
      return json({ ok: false, message: deleteErr.message ?? "Delete user failed" }, 400);
    }

    return json({ ok: true }, 200);
  } catch (e) {
    return json({ ok: false, message: `Unhandled error: ${e?.message ?? String(e)}` }, 500);
  }
});
