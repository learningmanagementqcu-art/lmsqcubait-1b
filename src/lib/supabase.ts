import { createClient } from "@supabase/supabase-js";

const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL || "https://xqvlghfofdwttlynlnrq.supabase.co";
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_R-2mXy1o9OunUAeCo3p5tw_YWb1mviA";

// Resilient storage wrapper: uses browser localStorage when available and mirrors
// to memory so QuotaExceededError, private mode, or iframe storage restrictions
// never drop an active login session mid-flow.
const memoryStorage = new Map<string, string>();

const safeAuthStorage = {
  getItem(key: string): string | null {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        const value = window.localStorage.getItem(key);
        if (value !== null) {
          memoryStorage.set(key, value);
          return value;
        }
      }
    } catch {
      // Fall back to in-memory mirror when localStorage is blocked
    }
    return memoryStorage.get(key) ?? null;
  },
  setItem(key: string, value: string): void {
    memoryStorage.set(key, value);
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(key, value);
      }
    } catch {
      // Keep active session in memory even if localStorage quota/access fails
    }
  },
  removeItem(key: string): void {
    memoryStorage.delete(key);
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage removal error
    }
  },
};

export const db = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: safeAuthStorage,
  },
});
