// Players and teams from an earlier tournament (migrations 0092, 0094), and manual add for a phone already in Tourny (0091).
// Run: node --test tests/import-players.test.mjs   (needs pnpm db:reset and the API on 8080)
import assert from 'node:assert/strict';
import test from 'node:test';
import { Api } from '../src/lib/api/core.ts';

const API = process.env.LOCAL_API_URL ?? 'http://127.0.0.1:8080';
const PASSWORD = process.env.LOCAL_QA_PASSWORD ?? 'TournyTest123!';
const QA_CUP = '90200000-0000-0000-0000-000000000001';      // open for registration
const COASTAL = '90200000-0000-0000-0000-000000000002';     // earlier league with approved players
const signIn = async (email) => {
  let kept = null;
  const c = new Api(API, { store: { get: () => kept, set: (s) => { kept = s; } } });
  const r = await c.auth.signInWithPassword({ email, password: PASSWORD });
  assert.ok(!r.error, r.error?.message);
  return c;
};
const data = (r) => { assert.ok(!r.error, r.error?.message); return typeof r.data === 'string' ? JSON.parse(r.data) : r.data; };

test('an organizer imports players from their earlier tournament once, as Pending', async () => {
  const org = await signIn('organizer@tourny.local');
  const { data: src } = await org.from('player_tournament_registrations').select('player_id').eq('tournament_id', COASTAL).eq('status', 'APPROVED').limit(3);
  const ids = src.map((r) => r.player_id);
  const first = data(await org.rpc('import_players_from_tournament', { p_target: QA_CUP, p_source: COASTAL, p_player_ids: ids }));
  assert.equal(first.ok, true);
  assert.equal(first.added + first.skipped, ids.length);
  const { data: rows } = await org.from('player_tournament_registrations').select('status').eq('tournament_id', QA_CUP).in('player_id', ids);
  assert.equal(rows.length, ids.length);
  const again = data(await org.rpc('import_players_from_tournament', { p_target: QA_CUP, p_source: COASTAL, p_player_ids: ids }));
  assert.equal(again.added, 0, 'a second import must not duplicate anyone');
});

test('someone who does not organize both tournaments cannot import', async () => {
  const player = await signIn('player@tourny.local');
  const r = data(await player.rpc('import_players_from_tournament', { p_target: QA_CUP, p_source: COASTAL }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'UNAUTHORIZED');
});

test('manual add works for a phone number that is already in Tourny', async () => {
  const org = await signIn('organizer@tourny.local');
  const { data: someone } = await org.from('player_profiles').select('phone').not('phone', 'is', null).limit(1).single();
  const r = data(await org.rpc('organizer_register_player', {
    p_tournament_id: QA_CUP, p_display_name: 'Existing Phone', p_phone: someone.phone, p_jersey_number: 7, p_jersey_size: 'XL', p_height_cm: 175,
  }));
  assert.equal(r.ok, true);
});

test('an organizer imports teams from their earlier league once, as Pending owner applications', async () => {
  const org = await signIn('organizer@tourny.local');
  const { data: src } = await org.from('teams').select('id,team_profile_id').eq('tournament_id', COASTAL).eq('status', 'ACTIVE');
  const first = data(await org.rpc('import_teams_from_tournament', { p_target: QA_CUP, p_source: COASTAL }));
  assert.equal(first.ok, true);
  assert.equal(first.added + first.skipped, src.length);
  assert.ok(first.added > 0, 'at least one team should come across');
  const { data: apps } = await org.from('team_owner_applications').select('status,team_profile_id').eq('tournament_id', QA_CUP).in('team_profile_id', src.map((t) => t.team_profile_id));
  assert.equal(apps.length, first.added);
  assert.ok(apps.every((a) => a.status === 'PENDING'), 'imported teams wait for approval');
  const again = data(await org.rpc('import_teams_from_tournament', { p_target: QA_CUP, p_source: COASTAL }));
  assert.equal(again.added, 0, 'a second import must not duplicate any team');
});

test('someone who does not organize both leagues cannot import teams', async () => {
  const player = await signIn('player@tourny.local');
  const r = data(await player.rpc('import_teams_from_tournament', { p_target: QA_CUP, p_source: COASTAL }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'UNAUTHORIZED');
});
