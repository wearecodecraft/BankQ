BankQ Flow Update

1. Keep the new root index.html in the project root, outside screens/. It routes first browser/device opening to screens/bankq_welcome_screen.html and later openings to screens/bankq_sign_in.html using localStorage. This applies per browser/profile and website origin. Clearing browser data or using a different browser/device resets the first-visit flag.
2. The shared supabase/bankq-supabase-app.js injects a hamburger menu on signed-in customer pages. The existing bottom navigation is not removed or replaced.
3. Upload/push the whole project structure. The root index.html and screens/ and supabase/ must remain at the same levels.
