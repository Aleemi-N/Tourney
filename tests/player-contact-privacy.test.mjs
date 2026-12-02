// Player phone numbers and dates of birth stay private (migration 0089).
// Run: node --test tests/player-contact-privacy.test.mjs   (needs pnpm db:reset and the API on 8080)
import assert from 'node:assert/strict';
import test from 'node:test';
import { Api } from '../src/lib/api/core.ts';

const API = process.env.LOCAL_API_URL ?? 'http://127.0.0.1:8080';
const PASSWORD = process.env.LOCAL_QA_PASSWORD ?? 'TournyTest123!';
const client = () => { let kept = null; return new Api(API, { store: { get: () => kept, set: (s) => { kept = s; } } }); };
const signIn = async (email) => { const c = client(); const r = await c.auth.signInWithPassword({ email, password: PASSWORD }); assert.ok(!r.error, r.error?.message); return c; };
const withContact = (rows) => (rows ?? []).filter((r) => r.phone || r.date_of_birth);

test('visitors and unrelated users cannot read player contact details', async () => {
  const anon = await client().from('player_profiles').select('id,phone,date_of_birth').limit(50);
  assert.equal(withContact(anon.data).length, 0, 'a visitor read phone numbers or birth dates');
  const list = await client().from('public_player_view').select('id,display_name').limit(5);
  assert.ok((list.data ?? []).length > 0, 'the public player list is empty for visitors (migration 0090)');

  const player = await signIn('player@tourny.local');
  const me = (await player.auth.getSession()).data.session.user.id;
  const mine = await player.from('player_profiles').select('user_id,phone,date_of_birth').limit(200);
  assert.equal(withContact(mine.data).filter((r) => r.user_id !== me).length, 0, 'a player read other players\' contact details');
});

test('the organizer still sees their own tournament\'s players', async () => {
  const org = await signIn('organizer@tourny.local');
  const r = await org.from('player_profiles').select('id,phone').limit(5);
  assert.ok(!r.error, r.error?.message);
  assert.ok(withContact(r.data).length > 0, 'organizer lost access to registered players');
});

test('the public live-auction feed carries no phone number, and the player count still works', async () => {
  const anon = client();
  const count = await anon.rpc('platform_player_count');
  assert.ok(Number(count.data) > 0, 'platform_player_count returned nothing');
  const { data: auctions } = await (await signIn('organizer@tourny.local')).from('auctions').select('id').limit(5);
  for (const a of auctions ?? []) {
    const s = await anon.rpc('get_auction_public_state', { p_auction_id: a.id });
    assert.ok(!JSON.stringify(s.data ?? {}).includes('"phone"'), 'public auction state contains a phone field');
  }
});
