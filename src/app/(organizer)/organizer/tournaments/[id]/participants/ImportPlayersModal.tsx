'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { CheckCircle2, History, Loader2 } from 'lucide-react';
import { importPlayersAction, importTeamsAction } from '@/app/actions/participants';
import { createClient } from '@/lib/api/client';
import { formatVolleyballPosition } from '@/lib/volleyball-positions';

type Source = { id: string; name: string; status: string };
type Player = { id: string; name: string; position: string | null; photo: string | null; already: boolean };

/** Bring approved players (or active teams) of one of the organizer's earlier tournaments into this one, as Pending. */
export function ImportPlayersModal({ tournamentId, open, onClose, kind = 'players' }: { tournamentId: string; open: boolean; onClose: () => void; kind?: 'players' | 'teams' }) {
  const teams = kind === 'teams';
  const noun = teams ? 'team' : 'player';
  const router = useRouter();
  const [sources, setSources] = useState<Source[] | null>(null);
  const [sourceId, setSourceId] = useState('');
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ added: number; skipped: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const api = createClient();
    (async () => {
      const { data: auth } = await api.auth.getUser();
      if (!auth.user) return;
      const { data } = await api.from('tournament_members').select('tournaments(id,name,status,start_date)')
        .eq('user_id', auth.user.id).eq('role', 'ORGANIZER').eq('status', 'ACTIVE');
      const list = ((data ?? []) as unknown as { tournaments: (Source & { start_date: string | null }) | null }[])
        .map((m) => m.tournaments).filter((x): x is Source & { start_date: string | null } => !!x && x.id !== tournamentId)
        .sort((a, b) => (b.start_date ?? '').localeCompare(a.start_date ?? ''));
      setSources(list);
    })();
  }, [open, tournamentId]);

  useEffect(() => {
    if (!sourceId) return;
    const api = createClient();
    (async () => {
      if (teams) {
        const [src, hereTeams, hereApps] = await Promise.all([
          api.from('teams').select('id,name,place,logo_path,team_profile_id').eq('tournament_id', sourceId).eq('status', 'ACTIVE'),
          api.from('teams').select('team_profile_id').eq('tournament_id', tournamentId),
          api.from('team_owner_applications').select('team_profile_id').eq('tournament_id', tournamentId),
        ]);
        const inHere = new Set([...(hereTeams.data ?? []), ...(hereApps.data ?? [])].map((r) => (r as { team_profile_id: string | null }).team_profile_id).filter(Boolean));
        const list = ((src.data ?? []) as { id: string; name: string; place: string | null; logo_path: string | null; team_profile_id: string | null }[])
          .map((r) => ({
            id: r.id, name: r.name, position: r.place,
            photo: r.logo_path ? api.storage.from('logos').getPublicUrl(r.logo_path).data.publicUrl : null,
            already: !!r.team_profile_id && inHere.has(r.team_profile_id),
          }))
          .sort((a, b) => Number(a.already) - Number(b.already) || a.name.localeCompare(b.name));
        setPlayers(list);
        setPicked(new Set(list.filter((p) => !p.already).map((p) => p.id)));
        return;
      }
      const [src, here] = await Promise.all([
        api.from('player_tournament_registrations').select('player_id,player_profiles(display_name,primary_position,photo_path)').eq('tournament_id', sourceId).eq('status', 'APPROVED'),
        api.from('player_tournament_registrations').select('player_id').eq('tournament_id', tournamentId),
      ]);
      const inHere = new Set(((here.data ?? []) as { player_id: string }[]).map((r) => r.player_id));
      const list = ((src.data ?? []) as unknown as { player_id: string; player_profiles: { display_name: string; primary_position: string | null; photo_path: string | null } | null }[])
        .filter((r) => r.player_profiles)
        .map((r) => ({
          id: r.player_id, name: r.player_profiles!.display_name, position: r.player_profiles!.primary_position,
          photo: r.player_profiles!.photo_path ? api.storage.from('avatars').getPublicUrl(r.player_profiles!.photo_path).data.publicUrl : null,
          already: inHere.has(r.player_id),
        }))
        .sort((a, b) => Number(a.already) - Number(b.already) || a.name.localeCompare(b.name));
      setPlayers(list);
      setPicked(new Set(list.filter((p) => !p.already).map((p) => p.id)));
    })();
  }, [sourceId, tournamentId, teams]);

  const available = useMemo(() => (players ?? []).filter((p) => !p.already), [players]);
  const allPicked = available.length > 0 && available.every((p) => picked.has(p.id));
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const close = () => { setSourceId(''); setPlayers(null); setPicked(new Set()); setError(null); setDone(null); onClose(); };

  async function submit() {
    setBusy(true); setError(null);
    const r = await (teams ? importTeamsAction : importPlayersAction)(tournamentId, sourceId, [...picked]);
    setBusy(false);
    if ('error' in r && r.error) return setError(r.error);
    setDone({ added: r.added ?? 0, skipped: r.skipped ?? 0 });
    router.refresh();
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div key="bd" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-40 bg-black/60" onClick={close} />
          <motion.div key="panel" initial={{ opacity: 0, y: 40, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="fixed inset-x-4 bottom-0 z-50 mx-auto flex max-h-[90vh] max-w-xl flex-col rounded-t-3xl border border-glass-border bg-surface shadow-card sm:inset-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl"
            role="dialog" aria-modal="true" aria-label={`Add ${noun}s from a past tournament`}>
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/20"><History className="h-4 w-4 text-primary" /></div>
                <div>
                  <h2 className="text-base font-bold text-text-primary">{teams ? 'Teams' : 'Players'} from a past tournament</h2>
                  <span className="text-xs font-semibold uppercase tracking-wider text-warning">Added to Pending Queue</span>
                </div>
              </div>
              <button type="button" onClick={close} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary">
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {done ? (
                <div className="flex flex-col items-center gap-3 py-8 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-success/15 text-success"><CheckCircle2 className="h-8 w-8" /></div>
                  <p className="text-lg font-bold text-text-primary">{done.added} {noun}{done.added === 1 ? '' : 's'} added</p>
                  <p className="text-sm text-text-secondary">{teams ? 'They are in the Pending list under Team Owners. Settle each fee and approve them as usual.' : 'They are in the Pending list. Choose each one\u2019s route and approve them as usual.'}{done.skipped ? ` ${done.skipped} were skipped: already here${teams ? ' or without an owner' : ''}.` : ''}</p>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  <p className="text-sm text-text-secondary">{teams
                    ? <>Pick one of your earlier tournaments. Its teams join this one as <strong>Pending</strong>, with the same owner, name, logo and colours. Players are not copied. Nobody is approved or charged until you decide.</>
                    : <>Pick one of your earlier tournaments. Its approved players join this one as <strong>Pending</strong>, with their photo, position and jersey details. Nobody is approved or charged until you decide.</>}</p>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-bold uppercase tracking-wider text-text-muted">Earlier tournament</span>
                    <select value={sourceId} onChange={(e) => { setPlayers(null); setPicked(new Set()); setSourceId(e.target.value); }} className="rounded-xl border border-border bg-surface-raised px-3 py-2.5 text-sm text-text-primary">
                      <option value="">{sources === null ? 'Loading…' : sources.length ? 'Choose a tournament' : 'No other tournaments of yours'}</option>
                      {(sources ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </label>

                  {sourceId && players === null ? <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-text-muted" /></div> : null}
                  {players && players.length === 0 ? <p className="text-sm text-text-muted">That tournament has no {teams ? 'teams' : 'approved players'}.</p> : null}
                  {players && players.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      <label className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                        <input type="checkbox" checked={allPicked} disabled={!available.length}
                          onChange={() => setPicked(allPicked ? new Set() : new Set(available.map((p) => p.id)))} className="h-4 w-4 accent-primary" />
                        Select all ({available.length})
                      </label>
                      <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border">
                        {players.map((p) => (
                          <li key={p.id}>
                            <label className={`flex items-center gap-3 px-3 py-2.5 ${p.already ? 'opacity-50' : 'cursor-pointer hover:bg-surface-muted'}`}>
                              <input type="checkbox" disabled={p.already} checked={p.already || picked.has(p.id)} onChange={() => toggle(p.id)} className="h-4 w-4 accent-primary" />
                              {p.photo
                                // eslint-disable-next-line @next/next/no-img-element
                                ? <img src={p.photo} alt="" className="h-9 w-9 rounded-full object-cover" />
                                : <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">{p.name.slice(0, 2).toUpperCase()}</span>}
                              <span className="flex-1">
                                <span className="block text-sm font-semibold text-text-primary">{p.name}</span>
                                <span className="block text-xs text-text-muted">{p.already ? 'Already in this tournament' : teams ? p.position ?? '' : p.position ? formatVolleyballPosition(p.position) : ''}</span>
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {error ? <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{error}</p> : null}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 border-t border-border px-6 py-4">
              <button type="button" onClick={close} className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-text-secondary hover:bg-surface-muted">{done ? 'Close' : 'Cancel'}</button>
              {!done ? (
                <button type="button" onClick={() => void submit()} disabled={busy || picked.size === 0}
                  className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <History className="h-4 w-4" />}
                  Add {picked.size} {noun}{picked.size === 1 ? '' : 's'}
                </button>
              ) : null}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
