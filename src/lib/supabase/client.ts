import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

export function getSupabaseBrowserClient() {
  if (client) return client;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    throw new Error(
      "Supabase не настроен: проверь NEXT_PUBLIC_SUPABASE_URL и NEXT_PUBLIC_SUPABASE_ANON_KEY (или NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) в Vercel."
    );
  }

  client = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
    realtime: {
      params: { eventsPerSecond: 10 },
    },
  });

  return client;
}

export async function ensureAnonymousSession() {
  const supabase = getSupabaseBrowserClient();
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (session?.user) return { supabase, user: session.user };

  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("anonymous") || message.includes("provider")) {
      throw new Error("Включи Anonymous Sign-Ins в Supabase: Authentication → Sign In / Providers → Anonymous Sign-Ins.");
    }
    throw error;
  }
  if (!data.user) throw new Error("Supabase не вернул пользователя после анонимного входа.");
  return { supabase, user: data.user };
}
