import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return respond({ error: "Sign in as a classroom admin first." }, 401);

    const callerClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: { user }, error: userError } = await callerClient.auth.getUser();
    if (userError || !user) return respond({ error: "Invalid session." }, 401);

    const adminClient = createClient(url, serviceKey);
    const { data: callerProfile, error: profileError } = await adminClient
      .from("profiles").select("role,account_status").eq("id", user.id).single();
    if (profileError || callerProfile?.role !== "admin" || callerProfile?.account_status !== "active") {
      return respond({ error: "Only active classroom admins can create student accounts." }, 403);
    }

    const body = await req.json();
    const display_name = String(body.display_name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const initial_balance = Number(body.initial_balance ?? 10000);
    if (!display_name || !email || password.length < 8 || !Number.isFinite(initial_balance) || initial_balance < 0 || initial_balance > 1000000000) {
      return respond({ error: "Enter a name, valid email, password of at least 8 characters, and a valid starting balance." }, 400);
    }

    // Create a one-use invite internally so the database trigger treats this as a normal student registration.
    const random = crypto.getRandomValues(new Uint8Array(8));
    const code = Array.from(random, b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
    const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
    const { error: inviteError } = await adminClient.from("classroom_invites").insert({
      code_hash: hash, max_uses: 1, uses: 0, expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      created_by: user.id
    });
    if (inviteError) return respond({ error: "Could not prepare the student account." }, 500);

    const { data, error } = await adminClient.auth.admin.createUser({
      email, password, email_confirm: true,
      user_metadata: { display_name, invite_code: code }
    });
    if (error) return respond({ error: error.message }, 400);

    const { error: balanceError } = await adminClient.from("profiles")
      .update({ virtual_balance: initial_balance }).eq("id", data.user.id);
    if (balanceError) return respond({ error: "Student created, but starting balance could not be set. Please review the profile." }, 500);

    return respond({ success: true, user_id: data.user.id });
  } catch (error) {
    return respond({ error: error instanceof Error ? error.message : "Unexpected server error." }, 500);
  }
});
