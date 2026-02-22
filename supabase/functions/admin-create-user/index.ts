// Setup type definitions for built-in Supabase Runtime APIs
import "@supabase/functions-js/edge-runtime.d.ts";

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type RoleKey = "admin" | "manager" | "worker";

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

    // ✅ Estos 2 ya los pone Supabase automáticamente
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");

    // ✅ Este lo pones tú como secret (NO empieza con SUPABASE_)
    const SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY");

    if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SERVICE_ROLE_KEY) {
      return json(
        { ok: false, message: "Missing env. Need SUPABASE_URL, SUPABASE_ANON_KEY (auto) and SERVICE_ROLE_KEY (secret)" },
        500
      );
    }

    const jwt = getJwtFromAuthHeader(req.headers.get("Authorization"));
    if (!jwt) return json({ ok: false, message: "Missing Authorization header" }, 401);

    // ✅ Cliente ANON con el JWT del caller (para getClaims y has_perm_role)
    const supabaseAuth = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    });

    // ✅ getClaims() es el método recomendado con los nuevos JWT (asymmetric); getUser() puede fallar
    const { data: claimsData, error: claimsErr } = await supabaseAuth.auth.getClaims(jwt);
    if (claimsErr || !claimsData?.claims?.sub) {
      const msg = claimsErr?.message ?? "Invalid JWT";
      return json({ ok: false, message: msg }, 401);
    }

    // ✅ Solo admin puede crear usuarios
    const { data: isAdmin, error: roleErr } = await supabaseAuth.rpc("has_perm_role", { role_key: "admin" });
    if (roleErr) return json({ ok: false, message: `Role check error: ${roleErr.message}` }, 500);
    if (isAdmin !== true) return json({ ok: false, message: "Forbidden (admin only)" }, 403);

    const body = await req.json().catch(() => null) as null | {
      email?: string;
      password?: string;
      full_name?: string;
      role_key?: RoleKey;
    };

    const email = (body?.email ?? "").trim().toLowerCase();
    const password = body?.password ?? "";
    const fullName = (body?.full_name ?? "").trim();
    const roleKey = (body?.role_key ?? "worker") as RoleKey;

    if (!email.includes("@")) return json({ ok: false, message: "Invalid email" }, 400);
    if (password.length < 6) return json({ ok: false, message: "Password must be at least 6 chars" }, 400);
    if (fullName.length < 2) return json({ ok: false, message: "Full name too short" }, 400);
    if (!["admin", "manager", "worker"].includes(roleKey)) return json({ ok: false, message: "Invalid role_key" }, 400);

    // ✅ Cliente con SERVICE ROLE para crear user en Auth
    const supabaseAdmin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });

    if (createErr || !created?.user) {
      return json({ ok: false, message: createErr?.message ?? "Create user failed" }, 400);
    }

    const newUserId = created.user.id;

    // ✅ upsert profile
    const { error: profErr } = await supabaseAdmin
      .from("profiles")
      .upsert({ id: newUserId, full_name: fullName, is_active: true }, { onConflict: "id" });

    if (profErr) return json({ ok: false, message: `Profile upsert failed: ${profErr.message}` }, 500);

    // ✅ buscar role_id por key
    const { data: roleRow, error: roleLookupErr } = await supabaseAdmin
      .from("permission_roles")
      .select("id")
      .eq("key", roleKey)
      .eq("is_active", true)
      .maybeSingle();

    if (roleLookupErr || !roleRow?.id) return json({ ok: false, message: `Role not found: ${roleKey}` }, 400);

    // ✅ asignar rol
    const { error: uprErr } = await supabaseAdmin
      .from("user_permission_roles")
      .insert({ user_id: newUserId, role_id: roleRow.id });

    // Si ya existe, ignorar (por si reintentan)
    if (uprErr && !String(uprErr.message).toLowerCase().includes("duplicate")) {
      return json({ ok: false, message: `Role assign failed: ${uprErr.message}` }, 500);
    }

    return json({ ok: true, user_id: newUserId }, 200);
  } catch (e) {
    return json({ ok: false, message: `Unhandled error: ${e?.message ?? String(e)}` }, 500);
  }
});
