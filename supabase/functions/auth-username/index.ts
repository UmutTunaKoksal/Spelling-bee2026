import { createClient } from "npm:@supabase/supabase-js@2.58.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-Client-Info, Apikey",
};

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      return json({ error: "Method not allowed" }, 405);
    }

    const { username, password } = await req.json();
    const name = typeof username === "string" ? username.trim().toLowerCase() : "";
    const pass = typeof password === "string" ? password : "";

    if (name.length < 3 || name.length > 24 || !/^[a-z0-9_.-]+$/.test(name)) {
      return json(
        { error: "Username must be 3-24 characters (letters, numbers, . _ - only)." },
        400
      );
    }
    if (pass.length < 6) {
      return json({ error: "Password must be at least 6 characters." }, 400);
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const { data: existing } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("username", name)
      .maybeSingle();
    if (existing) {
      return json({ error: "That username is already taken." }, 409);
    }

    // Password hashing is handled by Supabase Auth; email is a synthetic
    // placeholder that is never used for contact or verification.
    const email = `${name}@users.spellingbee.local`;
    const { data: created, error: createErr } =
      await supabaseAdmin.auth.admin.createUser({
        email,
        password: pass,
        email_confirm: true,
      });
    if (createErr || !created?.user) {
      const code = (createErr as { code?: string } | null)?.code ?? "";
      if (code === "email_exists") {
        return json({ error: "That username is already taken." }, 409);
      }
      return json({ error: "Could not create the account. Try again." }, 500);
    }

    const { error: profileErr } = await supabaseAdmin.from("profiles").insert({
      id: created.user.id,
      username: name,
    });
    if (profileErr) {
      await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      const code = (profileErr as { code?: string } | null)?.code ?? "";
      if (code === "23505") {
        return json({ error: "That username is already taken." }, 409);
      }
      return json({ error: "Could not create the account. Try again." }, 500);
    }

    return json({ ok: true }, 200);
  } catch (_err) {
    return json({ error: "Could not create the account. Try again." }, 500);
  }
});
