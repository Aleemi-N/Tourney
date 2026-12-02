import { router, useLocalSearchParams } from 'expo-router';
import { ChevronDown, ChevronUp, ClipboardList } from 'lucide-react-native';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { OrganizerFrame, TABS, useIsAuction } from '@/components/organizer';
import { EmbedPanel } from '@/components/embed-panel';
import { ExportPanel } from '@/components/exports';
import { TemplatePanel } from '@/components/template-panel';
import { QrCard } from '@/components/qr';
import { portalCard, Section } from '@/components/shell';
import { Text } from '@/components/text';
import { Button, ErrorText, Loading, StatusPill } from '@/components/ui';
import { api, siteUrl } from '@/lib/api';
import { radius, tint, useTheme } from '@/theme';

/** A closed-by-default section, for the tools used once or twice per tournament. */
function Fold({ title, children }: { title: string; children: ReactNode }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View style={[portalCard(t), { padding: 0, gap: 0 }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, paddingHorizontal: 16 }}>
        <Text style={{ color: t.text, fontSize: 15, fontWeight: '700' }}>{title}</Text>
        <Chevron size={20} color={t.textSecondary} />
      </Pressable>
      {open ? <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 10 }}>{children}</View> : null}
    </View>
  );
}

type Info = { name: string; slug: string; status: string; format: string | null; league_mode: string | null; description: string | null; approval_status: string | null; approval_submitted_at: string | null; approval_rejection_reason: string | null };

/** Overview of one tournament: status, numbers, registration control and the way to the other organizer pages. */
export default function OrganizerOverview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const [info, setInfo] = useState<Info | null>(null);
  const [counts, setCounts] = useState<{ players: number; pending: number; teams: number; fixtures: number } | null>(null);
  const [liveMatch, setLiveMatch] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qr, setQr] = useState('follow');
  const isAuction = useIsAuction(id);

  const load = useCallback(async () => {
    const count = (table: string, status?: string[]) => {
      let q = api.from(table).select('id', { count: 'exact', head: true }).eq('tournament_id', id);
      if (status) q = q.in('status', status);
      return q;
    };
    const [i, players, pending, teams, fixtures] = await Promise.all([
      api.from('tournaments').select('name,slug,status,format,league_mode,description,approval_status,approval_submitted_at,approval_rejection_reason').eq('id', id).maybeSingle(),
      count('player_tournament_registrations'), count('player_tournament_registrations', ['PENDING', 'CHANGES_REQUESTED']),
      count('teams'), count('matches'),
    ]);
    if (i.error) return setError(i.error.message);
    setInfo(i.data as Info | null);
    const lm = await api.from('matches').select('id').eq('tournament_id', id).in('status', ['LIVE', 'SCHEDULED']).order('status').order('program_order').limit(1).maybeSingle();
    setLiveMatch((lm.data?.id as string | undefined) ?? null);
    setCounts({ players: players.count ?? 0, pending: pending.count ?? 0, teams: teams.count ?? 0, fixtures: fixtures.count ?? 0 });
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  async function setRegistration(open: boolean) {
    setBusy(true);
    setError(null);
    const { error: e } = await api.from('tournaments').update({ status: open ? 'REGISTRATION' : 'PREPARATION' }).eq('id', id).in('status', open ? ['PREPARATION', 'LIVE'] : ['REGISTRATION']);
    setBusy(false);
    setConfirming(false);
    if (e) setError(e.message); else await load();
  }

  async function submitApproval() {
    setBusy(true);
    setError(null);
    const { data, error: e } = await api.rpc('submit_tournament_for_approval', { p_tournament_id: id });
    setBusy(false);
    const ok = (typeof data === 'string' ? JSON.parse(data) : data) as { ok?: boolean } | null;
    if (e || ok?.ok !== true) return setError(e?.message ?? 'Failed to submit for approval.');
    await load();
  }

  const stat = (label: string, value: number, onPress?: () => void) => (
    <Pressable key={label} disabled={!onPress} accessibilityRole={onPress ? 'link' : undefined} accessibilityLabel={`${value} ${label}`} onPress={onPress} style={{ flex: 1, alignItems: 'center', gap: 2, paddingVertical: 4 }}>
      <Text style={{ color: onPress && value > 0 ? t.warning : t.text, fontSize: 22, fontWeight: '800' }}>{value}</Text>
      <Text style={{ color: t.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' }}>{label}</Text>
    </Pressable>
  );

  const open = info?.status === 'REGISTRATION';
  const canReopen = info?.status === 'PREPARATION' || info?.status === 'LIVE';
  const qrs = info ? [
    { key: 'follow', label: 'Follow', title: info.name, subtitle: 'Scan to follow the tournament', value: `${siteUrl}/t/${info.slug}`, file: 'tournament-qr.png' },
    ...(open ? [
      { key: 'player', label: 'Players', title: 'Register as a player', subtitle: info.name, value: `${siteUrl}/t/${info.slug}/register/player`, file: 'player-registration-qr.png' },
      { key: 'team', label: 'Teams', title: 'Register your team', subtitle: info.name, value: `${siteUrl}/t/${info.slug}/register/team`, file: 'team-registration-qr.png' },
    ] : []),
  ] : [];
  const qrIndex = Math.max(0, qrs.findIndex((q) => q.key === qr));

  return (
    <OrganizerFrame id={id} current="index" title={info?.name ?? 'Tournament'}>
      {error ? <ErrorText>{error}</ErrorText> : null}
      {!info || !counts ? <Loading /> : (
        <>
          <View style={[portalCard(t), { gap: 14, padding: 16 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <StatusPill status={info.status} />
              {info.approval_status && info.approval_status !== 'APPROVED' ? <StatusPill status={info.approval_status} /> : null}
              <Text style={{ color: t.textMuted, fontSize: 13 }}>{info.format ? `${info.format[0]}${info.format.slice(1).toLowerCase()}` : 'Tournament'}{info.league_mode === 'AUCTION' ? ' · Auction' : ''}</Text>
            </View>
            {info.approval_status === 'PENDING_APPROVAL' ? <Text style={{ color: t.warning, fontSize: 14, fontWeight: '600' }}>Waiting for platform approval. You will be able to make the tournament public once it is approved.</Text> : null}
            {info.approval_status === 'REJECTED' && info.approval_rejection_reason ? <Text style={{ color: t.danger, fontSize: 14 }}>{info.approval_rejection_reason}</Text> : null}
            {info.description ? <Text numberOfLines={3} style={{ color: t.textSecondary, fontSize: 14, lineHeight: 20 }}>{info.description}</Text> : null}
            <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: t.border, paddingTop: 12 }}>
              {stat('Players', counts.players)}
              {stat('Waiting', counts.pending, () => router.push({ pathname: '/organizer/[id]/participants', params: { id } }))}
              {stat('Teams', counts.teams)}
              {stat('Fixtures', counts.fixtures)}
            </View>
            {open || canReopen ? (
              <View style={{ gap: 10, borderTopWidth: 1, borderTopColor: t.border, paddingTop: 12 }}>
                <Text style={{ color: t.textSecondary, fontSize: 14 }}>{confirming ? 'Close registration and move to preparation? Nobody new can register after this.' : open ? 'Registration is open. Players and teams can register.' : 'Registration is closed.'}</Text>
                {open && !confirming ? <Button tone="secondary" title="Close registration" onPress={() => setConfirming(true)} /> : null}
                {open && confirming ? (
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}><Button tone="secondary" title="Keep open" onPress={() => setConfirming(false)} /></View>
                    <View style={{ flex: 1 }}><Button title="Close it" loading={busy} onPress={() => void setRegistration(false)} /></View>
                  </View>
                ) : null}
                {!open ? <Button title="Reopen registration" loading={busy} onPress={() => void setRegistration(true)} /> : null}
              </View>
            ) : null}
          </View>

          {info.approval_status === 'REJECTED' || (info.approval_status === 'APPROVED' && !info.approval_submitted_at && info.status === 'DRAFT') ? (
            <Button tone="secondary" title={info.approval_status === 'REJECTED' ? 'Edit and resubmit for approval' : 'Submit for approval'} loading={busy} onPress={() => void submitApproval()} />
          ) : null}

          <Section title="Manage">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {TABS.filter((tab) => tab.key !== 'index' && (!tab.auctionOnly || isAuction)).map((tab) => {
                const Icon = tab.icon;
                const badge = tab.key === 'participants' && counts.pending > 0 ? counts.pending : 0;
                return (
                  <Pressable key={tab.key} accessibilityRole="link" accessibilityLabel={badge ? `${tab.label}, ${badge} waiting` : tab.label} onPress={() => router.push({ pathname: tab.path as '/organizer/[id]', params: { id } })}
                    style={({ pressed }) => ({ flexBasis: '30%', flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 88, padding: 10, borderRadius: radius['2xl'], borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, opacity: pressed ? 0.8 : 1 })}>
                    <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: tint(t.primary, 0.1) }}>
                      <Icon size={20} color={t.primary} />
                    </View>
                    <Text numberOfLines={1} style={{ color: t.text, fontSize: 13, fontWeight: '700' }}>{tab.label}</Text>
                    {badge ? <View style={{ position: 'absolute', top: 8, right: 8, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: t.warning }}><Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '800' }}>{badge}</Text></View> : null}
                  </Pressable>
                );
              })}
            </View>
          </Section>

          <Section title="Share">
            <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 4, gap: 4, borderRadius: radius['2xl'], backgroundColor: t.surfaceMuted }}>
              {qrs.map((q, i) => (
                <Pressable key={q.key} accessibilityRole="tab" accessibilityState={{ selected: i === qrIndex }} onPress={() => setQr(q.key)} style={{ flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.xl, backgroundColor: i === qrIndex ? t.surface : 'transparent' }}>
                  <Text style={{ color: i === qrIndex ? t.text : t.textSecondary, fontSize: 13, fontWeight: '700' }}>{q.label}</Text>
                </Pressable>
              ))}
            </View>
            <QrCard key={qrs[qrIndex].key} title={qrs[qrIndex].title} subtitle={qrs[qrIndex].subtitle} value={qrs[qrIndex].value} fileName={qrs[qrIndex].file} />
            <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/t/[slug]', params: { slug: info.slug } })} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44 }}>
              <ClipboardList size={16} color={t.primary} />
              <Text style={{ color: t.primary, fontSize: 14, fontWeight: '600' }}>View public page</Text>
            </Pressable>
          </Section>

          <View style={{ gap: 10 }}>
            <Fold title="Embed on your website"><EmbedPanel slug={info.slug} firstMatchId={liveMatch} /></Fold>
            <Fold title="Export spreadsheets"><ExportPanel tournamentId={id} slug={info.slug} /></Fold>
            <Fold title="Use as a template for the next one"><TemplatePanel sourceId={id} sourceName={info.name} /></Fold>
          </View>
        </>
      )}
    </OrganizerFrame>
  );
}
