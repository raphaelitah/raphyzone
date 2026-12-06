import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { getUserFromRequest } from '../_shared/auth.ts';
import { getServiceClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';

// Admin-only: `{ week_start }` starts the "Instagram redo" GitHub workflow for that week,
// but only when the review is finished (no draft left, at least one post marked 'redo').
// The browser cannot hold a GitHub token, so the dispatch happens here.
// Secret needed: GITHUB_DISPATCH_TOKEN (fine-grained PAT, this repo only, Actions: read and write).
const REPO = Deno.env.get('GITHUB_REPO') ?? 'raphaelitah/raphyzone';
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: corsHeaders });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const user = await getUserFromRequest(req);
    if (!user) return json({ error: 'Unauthorized' }, 401);
    const supabase = getServiceClient();
    const { data: caller } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
    if (caller?.role !== 'admin') return json({ error: 'Forbidden' }, 403);

    const { week_start } = await req.json();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(week_start))) return json({ error: 'week_start (YYYY-MM-DD) required' }, 400);
    // only real queue weeks, never an arbitrary date
    const days = (new Date(`${week_start}T00:00:00Z`).getTime() - Date.now()) / 86400000;
    if (!(days > -60 && days < 28)) return json({ error: 'week_start is outside the live queue window' }, 400);

    const { data: posts, error } = await supabase.from('social_posts').select('status').eq('week_start', week_start);
    if (error) return json({ error: error.message }, 400);
    const drafts = (posts ?? []).filter((p) => p.status === 'draft').length;
    const redo = (posts ?? []).filter((p) => p.status === 'redo').length;
    if (drafts) return json({ error: `${drafts} post(s) are still drafts: approve, kill or redo them first.` }, 409);
    if (!redo) return json({ error: 'No post is marked Redo for that week.' }, 409);

    const token = Deno.env.get('GITHUB_DISPATCH_TOKEN');
    if (!token) return json({ error: 'GITHUB_DISPATCH_TOKEN is not set on the server.' }, 500);
    const res = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/social-redo.yml/dispatches`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'raphyzone-admin',
      },
      body: JSON.stringify({ ref: 'main', inputs: { week_start } }),
    });
    if (res.status !== 204) return json({ error: `GitHub dispatch failed (${res.status}): ${(await res.text()).slice(0, 200)}` }, 502);
    return json({ ok: true, redo });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
