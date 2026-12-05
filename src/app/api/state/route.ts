import { connection, NextResponse } from 'next/server';
import { createSeedState } from '@/lib/seedData';
import {
  DEMO_STATE_ROW_ID,
  getSupabaseServer,
  STATE_TABLE,
  upsertDemoState,
} from '@/lib/supabaseServer';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

export async function GET(): Promise<NextResponse> {
  // Ensure Next.js 16 (with cacheComponents enabled) treats this route as dynamic per request.
  await connection();

  const supabase = getSupabaseServer();
  if (!supabase) {
    return NextResponse.json(
      { state: null, source: 'fallback' },
      { headers: NO_STORE_HEADERS },
    );
  }

  try {
    const { data, error } = await supabase
      .from(STATE_TABLE)
      .select('state')
      .eq('id', DEMO_STATE_ROW_ID)
      .maybeSingle();

    if (error || !data || data.state == null) {
      return NextResponse.json(
        { state: null, source: 'fallback' },
        { headers: NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      { state: data.state, source: 'supabase' },
      { headers: NO_STORE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      { state: null, source: 'fallback' },
      { headers: NO_STORE_HEADERS },
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  let body: { state?: unknown } | null = null;

  try {
    body = (await request.json()) as { state?: unknown } | null;
  } catch {
    body = null;
  }

  if (!body || typeof body.state !== 'object' || body.state === null || Array.isArray(body.state)) {
    return NextResponse.json({ error: 'Expected { state } JSON object.' }, { status: 400 });
  }

  const persisted = await upsertDemoState(body.state);
  return NextResponse.json({
    ok: true,
    source: persisted ? 'supabase' : 'fallback',
  });
}

export async function DELETE(): Promise<NextResponse> {
  const seed = createSeedState('ganga-rapid');
  const persisted = await upsertDemoState(seed);
  return NextResponse.json({
    ok: true,
    state: seed,
    source: persisted ? 'supabase' : 'fallback',
  });
}
