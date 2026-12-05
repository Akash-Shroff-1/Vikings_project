import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const STATE_TABLE = 'okghumo_state';
export const DEMO_STATE_ROW_ID = 'saturday-demo';

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Server-only Supabase client factory.
 * Returns null safely if env vars are missing or malformed so Next.js builds
 * and fallback demos never crash.
 */
export function getSupabaseServer(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceRoleKey || !isHttpUrl(url)) {
    return null;
  }

  try {
    return createClient(url, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  } catch {
    return null;
  }
}

/**
 * Best-effort server-side upsert of the Saturday demo state row.
 * Wrapped defensively so transient DB issues never break user-facing routes.
 */
export async function upsertDemoState(state: unknown): Promise<boolean> {
  const supabase = getSupabaseServer();
  if (!supabase) {
    return false;
  }

  try {
    const { error } = await supabase.from(STATE_TABLE).upsert(
      {
        id: DEMO_STATE_ROW_ID,
        state,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );
    return !error;
  } catch {
    return false;
  }
}
