// BankQ Supabase client configuration
// Replace SUPABASE_ANON_KEY with your project's public anon/publishable key.
// Never put a service_role or secret key in browser-side HTML/JavaScript.

(() => {
  const SUPABASE_URL = "https://nrsiswkwdttrsevwmnvj.supabase.co";
  const SUPABASE_ANON_KEY = "sb_publishable_SCaXmdfiexXEKlUPN0gWIA_Gx2VqHQr";

  window.bankqSupabase = null;

  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    console.warn("BankQ: Supabase SDK did not load.");
    return;
  }

  if (!SUPABASE_ANON_KEY || SUPABASE_ANON_KEY.includes("PASTE_YOUR_")) {
    console.warn("BankQ: Add your Supabase public anon/publishable key in supabase-config.js.");
    return;
  }

  window.bankqSupabase = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
  );
  console.info("BankQ: Supabase client initialized.");
})();
