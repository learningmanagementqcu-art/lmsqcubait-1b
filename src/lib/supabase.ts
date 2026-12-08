import { createClient } from "@supabase/supabase-js";

const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL || "https://xqvlghfofdwttlynlnrq.supabase.co";
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_R-2mXy1o9OunUAeCo3p5tw_YWb1mviA";

const authLocks = new Map<string, Promise<unknown>>();

async function safeAuthLock<R>(
  name: string,
  _acquireTimeout: number,
  fn: () => Promise<R>,
): Promise<R> {
  const prev = authLocks.get(name) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => next);
  authLocks.set(name, chained);
  await prev.catch(() => undefined);
  try {
    return await fn();
  } finally {
    release();
    if (authLocks.get(name) === chained) {
      authLocks.delete(name);
    }
  }
}

export const db = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    lock: safeAuthLock,
  },
});
