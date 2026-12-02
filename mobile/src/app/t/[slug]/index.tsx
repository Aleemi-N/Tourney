import { Link, router, Stack, useLocalSearchParams } from 'expo-router';
import { Calendar, CalendarDays, ChartColumn, ChevronRight, List, MapPin, Radio, User, Users, Volleyball } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, View, type DimensionValue } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '@/components/text';
import { Body, Button, Card, StatusPill } from '@/components/ui';
import { AnnouncementsCard } from '@/components/announcements';
import { TournamentAwards } from '@/components/awards';
import { FollowButton } from '@/components/follow-button';
import { Empty, Loading, shortOf, Sponsors, Tile, useTournament } from '@/components/tournament';
import { radius, tint, useTheme } from '@/theme';

const formatLabel = (format: string, mode: string | null | undefined) =>
  format === 'LEAGUE' ? (mode === 'AUCTION' ? 'League · Auction' : 'League · Registered teams') : format === 'KNOCKOUT' ? 'Knockout' : format[0] + format.slice(1).toLowerCase();

const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null);

/** The tournament's overview page: facts, live banner, teams and the Explore tiles. */
export default function TournamentOverview() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const t = useTheme();
  const { tournament, teams, extras } = useTournament(slug);
  const [fullText, setFullText] = useState(false);
  const [measured, setClipped] = useState(false);

  if (tournament === undefined) return <SafeAreaView style={{ flex: 1, backgroundColor: t.background }}><Loading /></SafeAreaView>;
  if (tournament === null) return <SafeAreaView style={{ flex: 1, backgroundColor: t.background, padding: 16 }}><Empty text="This tournament is unavailable or no longer public." /></SafeAreaView>;

  const clipped = measured || (tournament.description?.length ?? 0) > 220;
  const dates = [fmt(tournament.start_date), fmt(tournament.end_date)].filter(Boolean).join(' – ');
  const facts = [
    { icon: Calendar, label: 'Dates', value: dates },
    { icon: MapPin, label: 'Venue', value: tournament.venue },
    { icon: Users, label: 'Teams', value: `${teams.length} team${teams.length === 1 ? '' : 's'} registered` },
  ].filter((f) => f.value);
  const tiles = [
    { id: 'fixtures', icon: CalendarDays, title: 'Fixtures', text: 'Upcoming matches' }, { id: 'results', icon: List, title: 'Results', text: 'Completed scores' },
    { id: 'table', icon: ChartColumn, title: 'Table', text: 'League standings' }, { id: 'teams', icon: Users, title: 'Teams', text: 'All teams' },
    { id: 'players', icon: User, title: 'Players', text: 'Player roster' },
  ] as const;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: t.background }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}>
        <Pressable accessibilityRole="link" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={{ minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' }}>
          <Text style={{ color: t.textSecondary, fontSize: 13, fontWeight: '600' }}>← Back to Tournaments</Text>
        </Pressable>
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Volleyball size={14} color={t.primary} />
            <Text style={{ color: t.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase' }}>{tournament.sport ?? 'Volleyball'}</Text>
          </View>
          <Text accessibilityRole="header" numberOfLines={3} style={{ color: t.text, fontSize: 26, lineHeight: 31, fontWeight: '800', letterSpacing: -0.6 }}>{tournament.name}</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <StatusPill status={tournament.status} />
            {tournament.format ? <StatusPill tone="neutral" label={formatLabel(tournament.format, tournament.league_mode)} /> : null}
          </View>
          {tournament.description ? (
            <Pressable disabled={!clipped} accessibilityRole={clipped ? 'button' : undefined} accessibilityLabel={clipped ? (fullText ? 'Show less' : 'Read the full description') : undefined} onPress={() => setFullText(!fullText)} style={{ gap: 4 }}>
              <Text numberOfLines={fullText ? undefined : 4} onTextLayout={(e) => { if (!fullText && e.nativeEvent.lines.length > 4) setClipped(true); }} style={{ color: t.textSecondary, fontSize: 15, lineHeight: 22 }}>{tournament.description}</Text>
              {clipped ? <Text style={{ color: t.primary, fontSize: 14, fontWeight: '700' }}>{fullText ? 'Show less' : 'Read more'}</Text> : null}
            </Pressable>
          ) : null}
          <FollowButton kind="TOURNAMENT" targetId={tournament.id} name="tournament" />
        </View>

        {extras?.stream_url ? <Button title="Watch live" accessibilityLabel="Watch the live stream" onPress={() => void Linking.openURL(extras.stream_url as string)} /> : null}

        <Card style={{ padding: 0, gap: 0 }}>
          {facts.map((f, i) => (
            <View key={f.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.border }}>
              <View style={{ width: 36, height: 36, borderRadius: radius.lg, backgroundColor: t.surfaceMuted, alignItems: 'center', justifyContent: 'center' }}><f.icon size={18} color={t.primary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.textMuted, fontSize: 12 }}>{f.label}</Text>
                <Text style={{ color: t.text, fontSize: 15, fontWeight: '700' }}>{f.value}</Text>
              </View>
            </View>
          ))}
        </Card>

        {tournament.status === 'LIVE' ? (
          <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/t/[slug]/live', params: { slug } })}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: radius['2xl'], borderWidth: 1, borderColor: tint(tournament.status === 'LIVE' ? t.live : t.success, 0.3), backgroundColor: tint(tournament.status === 'LIVE' ? t.live : t.success, 0.08) }}>
            <Radio size={26} color={tournament.status === 'LIVE' ? t.live : t.success} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: tournament.status === 'LIVE' ? t.live : t.success, fontSize: 17, fontWeight: '700' }}>{tournament.status === 'LIVE' ? 'Live now' : 'Registration is open'}</Text>
              <Text style={{ color: t.textSecondary, fontSize: 14 }}>{tournament.status === 'LIVE' ? 'Matches, auction and lot draw as they happen' : 'Join as a player or apply with a team'}</Text>
            </View>
            <ChevronRight size={20} color={t.textMuted} />
          </Pressable>
        ) : null}

        {tournament.status === 'REGISTRATION' ? (
          <View style={{ gap: 12, padding: 16, borderRadius: radius['2xl'], borderWidth: 1, borderColor: tint(t.success, 0.3), backgroundColor: tint(t.success, 0.07) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Radio size={22} color={t.success} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.success, fontSize: 16, fontWeight: '800' }}>Registration is open</Text>
                <Text style={{ color: t.textSecondary, fontSize: 13 }}>Join as a player or apply with a team</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><Link href={{ pathname: '/register/player/[slug]', params: { slug } }} asChild><Button title="As a player" accessibilityLabel="Register as a player" onPress={() => {}} /></Link></View>
              <View style={{ flex: 1 }}><Link href={{ pathname: '/register/team/[slug]', params: { slug } }} asChild><Button tone="secondary" title="With a team" accessibilityLabel="Apply with a team" onPress={() => {}} /></Link></View>
            </View>
          </View>
        ) : null}

        <AnnouncementsCard tournamentId={tournament.id} />

        <TournamentAwards tournamentId={tournament.id} slug={slug} />

        {teams.length > 0 ? (
          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Text accessibilityRole="header" style={{ color: t.text, fontSize: 20, fontWeight: '700' }}>Teams</Text>
              <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/t/[slug]/teams', params: { slug } })} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: t.primary, fontSize: 14, fontWeight: '600' }}>See all</Text></Pressable>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {teams.slice(0, 6).map((team) => (
                <View key={team.id} style={{ width: '48%' as DimensionValue, flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.xl, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface }}>
                  <View style={{ width: 40, height: 40, borderRadius: radius.lg, backgroundColor: team.primary_color ?? t.primary, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{shortOf(team)}</Text>
                  </View>
                  <Text numberOfLines={2} style={{ flex: 1, color: t.text, fontSize: 14, fontWeight: '600' }}>{team.name}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        <View style={{ gap: 10 }}>
          <Text accessibilityRole="header" style={{ color: t.text, fontSize: 20, fontWeight: '700' }}>Explore</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {tiles.map((tile) => (
              <Pressable key={tile.id} accessibilityRole="link" accessibilityLabel={tile.title} onPress={() => router.push({ pathname: `/t/[slug]/${tile.id}`, params: { slug } })}
                style={{ flexBasis: '30%', flexGrow: 1, alignItems: 'center', paddingVertical: 14, paddingHorizontal: 8, gap: 8, borderRadius: radius['2xl'], borderWidth: 1, borderColor: t.border, backgroundColor: t.surface }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: tint(t.primary, 0.1), alignItems: 'center', justifyContent: 'center' }}><tile.icon size={20} color={t.primary} /></View>
                <Text numberOfLines={1} style={{ color: t.text, fontSize: 14, fontWeight: '700' }}>{tile.title}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <Sponsors sponsors={extras?.sponsors ?? []} />
        <Body muted>Built on the Tourny platform.</Body>
      </ScrollView>
    </SafeAreaView>
  );
}
