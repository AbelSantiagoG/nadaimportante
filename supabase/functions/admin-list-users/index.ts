// Lista todos los usuarios (profiles + roles). Solo admin. Usa service role para no depender de RLS.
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

type UserRow = { id: string; full_name: string | null; roles: string };

Deno.serve(async (req) => {
  try {
    if (req.method === "OPTIONS") return json({ ok: true }, 200);

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
    const SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY");

    if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SERVICE_ROLE_KEY) {
      return json({ ok: false, message: "Missing env" }, 500);
    }

    const jwt = getJwtFromAuthHeader(req.headers.get("Authorization"));
    if (!jwt) return json({ ok: false, message: "Missing Authorization header" }, 401);

    const supabaseAuth = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    });

    const { data: claimsData, error: claimsErr } = await supabaseAuth.auth.getClaims(jwt);
    if (claimsErr || !claimsData?.claims?.sub) {
      return json({ ok: false, message: claimsErr?.message ?? "Invalid JWT" }, 401);
    }

    const { data: isAdmin, error: roleErr } = await supabaseAuth.rpc("has_perm_role", { role_key: "admin" });
    if (roleErr) return json({ ok: false, message: `Role check: ${roleErr.message}` }, 500);
    if (isAdmin !== true) return json({ ok: false, message: "Forbidden (admin only)" }, 403);

    const supabaseAdmin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: rows, error } = await supabaseAdmin
      .from("profiles")
      .select("id, full_name, user_permission_roles(permission_roles!user_permission_roles_role_id_fkey(key))")
      .order("full_name", { ascending: true });

    if (error) return json({ ok: false, message: error.message }, 500);

    const list: UserRow[] = (rows ?? []).map((u: any) => {
      const keys: string[] =
        (u.user_permission_roles ?? [])
          .map((x: any) => x?.permission_roles?.key)
          .filter(Boolean) ?? [];
      const uniq = Array.from(new Set(keys));
      return {
        id: u.id,
        full_name: u.full_name,
        roles: uniq.length ? uniq.join(", ") : "—",
      };
    });

    return json({ ok: true, users: list }, 200);
  } catch (e) {
    return json({ ok: false, message: String(e?.message ?? e) }, 500);
  }
});
