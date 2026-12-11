import assert from 'node:assert/strict';
import pg from 'pg';

// Reset Auction (migration 0093) on the seeded live Coastal auction. Rolled back at the end.
const client = new pg.Client({ connectionString: process.env.LOCAL_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:5440/tourny' });
await client.connect();

const as = async (email) => {
  await client.query('RESET ROLE');
  const { rows } = await client.query('SELECT id FROM auth.users WHERE email=$1', [email]);
  await client.query("SELECT set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)", [JSON.stringify({ sub: rows[0].id, role: 'authenticated' }), rows[0].id]);
  await client.query('SET LOCAL ROLE authenticated');
};
const raw = async (sql, args = []) => { await client.query('RESET ROLE'); return (await client.query(sql, args)).rows; };
const T = '90200000-0000-0000-0000-000000000002';

try {
  await client.query('BEGIN');
  const [{ id: aid }] = await raw('SELECT id FROM public.auctions WHERE tournament_id=$1', [T]);
  const approved = (await raw("SELECT count(*)::int n FROM public.player_tournament_registrations WHERE tournament_id=$1 AND status='APPROVED'", [T]))[0].n;
  const kept = (await raw("SELECT count(*)::int n FROM public.team_players WHERE tournament_id=$1 AND acquisition_type<>'AUCTION'", [T]))[0].n;

  await client.query('SAVEPOINT s');
  await as('player@tourny.local');
  await assert.rejects(client.query('SELECT public.reset_auction($1)', [aid]), /Unauthorized/, 'a player must not reset an auction');
  await client.query('ROLLBACK TO SAVEPOINT s');

  await as('organizer@tourny.local');
  const r = (await client.query('SELECT public.reset_auction($1) r', [aid])).rows[0].r;
  assert.equal(r.ok, true);

  assert.equal((await raw('SELECT count(*)::int n FROM public.auctions WHERE tournament_id=$1', [T]))[0].n, 0, 'auction is gone, back to Prepare');
  assert.equal((await raw("SELECT count(*)::int n FROM public.team_players WHERE tournament_id=$1 AND acquisition_type='AUCTION'", [T]))[0].n, 0, 'bought players left their teams');
  assert.equal((await raw("SELECT count(*)::int n FROM public.team_players WHERE tournament_id=$1 AND acquisition_type<>'AUCTION'", [T]))[0].n, kept, 'icon/setter/direct players stay');
  assert.equal((await raw("SELECT count(*)::int n FROM public.player_tournament_registrations WHERE tournament_id=$1 AND status='APPROVED'", [T]))[0].n, approved, 'approvals stay');
  assert.equal((await raw("SELECT count(*)::int n FROM public.audit_logs WHERE tournament_id=$1 AND action='AUCTION_RESET'", [T]))[0].n, 1, 'reset is logged');

  await raw("INSERT INTO public.auctions(tournament_id,starting_purse,minimum_bid_increment,minimum_acquisition_reserve_price,status) VALUES ($1,1000,50,100,'COMPLETED')", [T]);
  const [{ id: done }] = await raw('SELECT id FROM public.auctions WHERE tournament_id=$1', [T]);
  await as('organizer@tourny.local');
  await assert.rejects(client.query('SELECT public.reset_auction($1)', [done]), /completed auction cannot be reset/);
  console.log('reset-auction: ok');
} finally {
  await client.query('ROLLBACK').catch(() => {});
  await client.end();
}
