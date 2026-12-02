# BankQ Customer App Package

## Included
- Eight individual customer screen HTML prototypes
- `BankQ_Connected_Customer_App.html` (combined prototype)
- Original BankQ logo asset
- Supabase client starter configuration
- Supabase starter database schema

## Supabase setup
1. Open your Supabase project dashboard.
2. Go to Project Settings / API (or API Keys).
3. Copy the **public anon/publishable key** for the project.
4. Open `supabase/supabase-config.js` and replace:
   `PASTE_YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY_HERE`
   with that public key.
5. In Supabase, open SQL Editor and run `supabase/bankq_supabase_schema.sql`.
6. Serve the HTML files from a local web server or hosting site. The pages load the Supabase JS v2 CDN and the shared config file.

## Important
- Your project URL is already entered: `https://nrsiswkwdttrsevwmnvj.supabase.co`
- Do **not** use the Supabase `service_role` or secret key in browser code.
- The Supabase client is initialized when the public key is added, but existing buttons and sample data are not yet wired to database operations.
- Real QR validation, check-in approval, reward crediting, public queue summaries, and abuse protection require secure server-side functions and appropriate RLS policies before a live launch.
- All branch, visit, queue and points shown in these prototypes are sample data.


## Customer-page integration
- Each of the 8 individual pages now loads `supabase/bankq-supabase-app.js`.
- The shared adapter includes sign-up/sign-in, branch retrieval, profile read/save, queue report insert, visit history retrieval, reward history retrieval and branch queue summary retrieval.
- The welcome screen offers account creation/sign-in; other pages require an authenticated user for saved-data actions.
- For QR check-in, deploy the `verify-branch-qr` Edge Function and run `bankq_qr_tokens.sql`. A branch display/token issuer must securely create short-lived token hashes. The client cannot approve a check-in itself.
- Run both `bankq_supabase_schema.sql` and `bankq_qr_tokens.sql` in SQL Editor.
- Add branch rows in `public.branches` before the branch finder can show participating branches.
- To issue a QR token, a trusted branch display/server must generate a random token, store only its SHA-256 hash in `branch_qr_tokens`, and display the raw token as QR content. Set a short expiry (e.g. 5 minutes). Never create tokens from client JavaScript.
- Review RLS and Edge Function deployment in a test project before launch. This is an integration starter, not a security audit.


## Separate authentication screens (added)
- `screens/bankq_sign_in.html` is the dedicated sign-in page.
- `screens/bankq_create_account.html` is the dedicated registration page.
- Welcome routes to Create Account or Sign In; successful sign-in opens the Home Dashboard.
- The shared adapter no longer inserts the login form above every customer screen.
- Run `supabase/bankq_auth_flow_and_schema_patch.sql` in your existing Supabase project to create profiles automatically for new Auth users and apply the profile/branch/report policies and schema compatibility columns.
- The migration does not create a privileged developer/admin role. Your account is a normal customer test account.


## Separate authentication screens (added)
- `screens/bankq_sign_in.html` is the dedicated sign-in page.
- `screens/bankq_create_account.html` is the dedicated registration page.
- Welcome routes to Create Account or Sign In; successful sign-in opens the Home Dashboard.
- The shared adapter no longer inserts the login form above every customer screen.
- Run `supabase/bankq_auth_flow_and_schema_patch.sql` in your existing Supabase project to create profiles automatically for new Auth users and apply the profile/branch/report policies and schema compatibility columns.
- The migration does not create a privileged developer/admin role. Your account is a normal customer test account.


## Separate authentication screens (added)
- `screens/bankq_sign_in.html` is the dedicated sign-in page.
- `screens/bankq_create_account.html` is the dedicated registration page.
- Welcome routes to Create Account or Sign In; successful sign-in opens the Home Dashboard.
- The shared adapter no longer inserts the login form above every customer screen.
- Run `supabase/bankq_auth_flow_and_schema_patch.sql` in your existing Supabase project to create profiles automatically for new Auth users and apply the profile/branch/report policies and schema compatibility columns.
- The migration does not create a privileged developer/admin role. Your account is a normal customer test account.


## Separate authentication screens (added)
- `screens/bankq_sign_in.html` is the dedicated sign-in page.
- `screens/bankq_create_account.html` is the dedicated registration page.
- Welcome routes to Create Account or Sign In; successful sign-in opens the Home Dashboard.
- The shared adapter no longer inserts the login form above every customer screen.
- Run `supabase/bankq_auth_flow_and_schema_patch.sql` in your existing Supabase project to create profiles automatically for new Auth users and apply the profile/branch/report policies and schema compatibility columns.
- The migration does not create a privileged developer/admin role. Your account is a normal customer test account.
