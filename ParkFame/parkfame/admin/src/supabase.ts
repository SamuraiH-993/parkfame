import { createClient } from '@supabase/supabase-js';

// The anon (public) key is meant to be in the browser. Never put the service-role key here.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_ANON_KEY as string,
);
