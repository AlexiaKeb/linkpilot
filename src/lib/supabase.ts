import { createClient } from "@supabase/supabase-js";

// Clé "publishable" : publique par conception, la sécurité repose sur les règles RLS de la base.
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
);
