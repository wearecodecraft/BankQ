// Supabase Edge Function: verify-branch-qr
// Deploy: supabase functions deploy verify-branch-qr
// SUPABASE_SERVICE_ROLE_KEY is server-only; never put it in browser code.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const headers = { ...corsHeaders, "Content-Type": "application/json" };
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return new Response(JSON.stringify({ error: "Sign-in required" }), { status: 401, headers });
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return new Response(JSON.stringify({ error: "Invalid session" }), { status: 401, headers });
    const body = await req.json();
    const token = body?.token;
    if (typeof token !== "string" || token.trim().length < 12) {
      return new Response(JSON.stringify({ error: "Invalid QR token" }), { status: 400, headers });
    }
    const admin = createClient(url, service);
    const { data: rows, error: consumeError } = await admin.rpc("consume_branch_qr_token", {
      p_token_hash: await sha256(token.trim())
    });
    if (consumeError) throw consumeError;
    const branchId = rows?.[0]?.branch_id;
    if (!branchId) return new Response(JSON.stringify({ error: "QR token expired or already used" }), { status: 400, headers });
    const { data: inserted, error: insertError } = await admin.from("checkins")
      .insert({ user_id: user.id, branch_id: branchId, verification_status: "verified" })
      .select("id").single();
    if (insertError) throw insertError;
    return new Response(JSON.stringify({ success: true, checkin_id: inserted.id, message: "Check-in verified and saved." }), { headers });
  } catch (e) {
    return new Response(JSON.stringify({ error: e?.message || "Verification failed" }), { status: 500, headers });
  }
});

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash)).map(b=>b.toString(16).padStart(2,"0")).join("");
}
