'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { createClient } from '@/lib/api/client';
import { rupees, STATUS_LABEL } from '@/lib/payments-client';

type Kind = 'PLAYER' | 'TEAM';
type Payment = { kind: Kind; registration_id: string; status: string };
const SETTLED = ['PAID', 'WAIVED', 'PARTIALLY_REFUNDED'];

async function fetchFees(tournamentId: string) {
  const api = createClient();
  const [f, p] = await Promise.all([
    api.rpc('get_registration_fees', { p_tournament_id: tournamentId }),
    api.rpc('list_registration_payments', { p_tournament_id: tournamentId }),
  ]);
  const fee = f.data as { player_fee?: number; team_fee?: number } | null;
  return { player: Number(fee?.player_fee ?? 0), team: Number(fee?.team_fee ?? 0), payments: (p.data ?? []) as unknown as Payment[] };
}

/** Registration fees and payment status for one tournament, so cards can show "Mark paid" and block Approve until settled. */
export function useRegistrationFees(tournamentId: string) {
  const [fees, setFees] = useState({ PLAYER: 0, TEAM: 0 });
  const [payments, setPayments] = useState<Payment[]>([]);

  const apply = useCallback((d: Awaited<ReturnType<typeof fetchFees>>) => {
    setFees({ PLAYER: d.player, TEAM: d.team });
    setPayments(d.payments);
  }, []);
  const reload = useCallback(async () => apply(await fetchFees(tournamentId)), [apply, tournamentId]);

  useEffect(() => {
    let live = true;
    void fetchFees(tournamentId).then((d) => { if (live) apply(d); });
    return () => { live = false; };
  }, [apply, tournamentId]);

  const statusOf = (kind: Kind, id: string) => payments.find((x) => x.kind === kind && x.registration_id === id)?.status ?? 'DUE';
  const unpaid = (kind: Kind, id: string) => fees[kind] > 0 && !SETTLED.includes(statusOf(kind, id));
  return { fees, statusOf, unpaid, reload };
}

/** Fee status for one pending registration, with Mark paid / Waive fee. Renders nothing when there is no fee. */
export function FeeLine({ kind, registrationId, tournamentId, fee, status, onChanged }: {
  kind: Kind; registrationId: string; tournamentId: string; fee: number; status: string; onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState<'PAID' | 'WAIVED' | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (fee <= 0) return null;
  const settled = SETTLED.includes(status);

  async function mark(as: 'PAID' | 'WAIVED') {
    setBusy(as);
    setError(null);
    const { error: e } = await createClient().rpc('mark_registration_paid', { p_kind: kind, p_registration_id: registrationId, p_status: as });
    setBusy(null);
    if (e) setError('Could not update the fee. Refresh and try again.');
    else await onChanged();
  }

  return (
    <div className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
        <span className="whitespace-nowrap font-semibold text-text-primary">Fee {rupees(fee)}</span>
        <span className={`whitespace-nowrap text-xs font-bold ${settled ? 'text-success' : 'text-warning'}`}>{STATUS_LABEL[status] ?? status}</span>
      </div>
      {status === 'SUBMITTED' ? (
        <p className="mt-1.5 text-xs text-text-secondary">
          They sent a UPI payment. Check it on the <Link className="font-semibold text-primary underline" href={`/organizer/tournaments/${tournamentId}/payments`}>Payments</Link> page, or mark it here.
        </p>
      ) : null}
      {!settled ? (
        <div className="mt-2 flex gap-2">
          <button type="button" disabled={busy !== null} onClick={() => void mark('PAID')}
            className="h-9 flex-1 rounded-lg bg-primary px-3 text-xs font-bold text-text-inverse disabled:opacity-50 flex items-center justify-center gap-1.5 whitespace-nowrap">
            {busy === 'PAID' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Mark paid
          </button>
          <button type="button" disabled={busy !== null} onClick={() => void mark('WAIVED')}
            className="h-9 flex-1 rounded-lg border border-border bg-surface-muted px-3 text-xs font-bold text-text-primary disabled:opacity-50 flex items-center justify-center gap-1.5 whitespace-nowrap">
            {busy === 'WAIVED' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Waive fee
          </button>
        </div>
      ) : null}
      {error ? <p className="mt-1.5 text-xs text-danger">{error}</p> : null}
    </div>
  );
}
