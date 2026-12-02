import { Award, Calendar, ChartColumn, CreditCard, Gavel, LayoutDashboard, ListOrdered, Megaphone, Settings, Shield, Shuffle, Trophy, UserCog, Users, Wallet, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { TabFrame } from '@/components/tab-frame';
import { api } from '@/lib/api';

export const TABS = [
  { key: 'index', label: 'Overview', path: '/organizer/[id]', icon: LayoutDashboard },
  { key: 'participants', label: 'Players', path: '/organizer/[id]/participants', icon: Users },
  { key: 'teams', label: 'Teams', path: '/organizer/[id]/teams', icon: Shield },
  { key: 'fixtures', label: 'Fixtures', path: '/organizer/[id]/fixtures', icon: Calendar },
  { key: 'lot', label: 'Lot Draw', path: '/organizer/[id]/lot', icon: Shuffle, auctionOnly: true },
  { key: 'auction', label: 'Auction', path: '/organizer/[id]/auction', icon: Gavel, auctionOnly: true },
  { key: 'payments', label: 'Payments', path: '/organizer/[id]/payments', icon: CreditCard },
  { key: 'finance', label: 'Finance', path: '/organizer/[id]/finance', icon: Wallet },
  { key: 'certificates', label: 'Certificates', path: '/organizer/[id]/certificates', icon: Award },
  { key: 'announce', label: 'Announce', path: '/organizer/[id]/announce', icon: Megaphone },
  { key: 'awards', label: 'Awards', path: '/organizer/[id]/awards', icon: Trophy },
  { key: 'standings', label: 'Standings', path: '/organizer/[id]/standings', icon: ListOrdered },
  { key: 'insights', label: 'Insights', path: '/organizer/[id]/insights', icon: ChartColumn },
  { key: 'staff', label: 'Staff', path: '/organizer/[id]/staff', icon: UserCog },
  { key: 'settings', label: 'Settings', path: '/organizer/[id]/settings', icon: Settings },
] as readonly { key: string; label: string; path: string; icon: LucideIcon; auctionOnly?: boolean }[];

export type OrganizerTab = 'index' | 'participants' | 'teams' | 'fixtures' | 'lot' | 'auction' | 'payments' | 'finance' | 'certificates' | 'announce' | 'awards' | 'standings' | 'insights' | 'staff' | 'settings';

/** The tournament name for the page header. */
export function useTournamentName(id: string) {
  const [name, setName] = useState('');
  useEffect(() => {
    api.from('tournaments').select('name').eq('id', id).maybeSingle().then(({ data }) => setName((data?.name as string | undefined) ?? ''));
  }, [id]);
  return name;
}

/** Shared frame of the organizer screens: back link, title, and the page tabs. */
/** True for an auction league, which has the lot draw and auction pages. */
export function useIsAuction(id: string) {
  const [auction, setAuction] = useState(false);
  useEffect(() => {
    api.from('tournaments').select('format,league_mode').eq('id', id).maybeSingle().then(({ data }) => setAuction(data?.format === 'LEAGUE' && data?.league_mode === 'AUCTION'));
  }, [id]);
  return auction;
}

export function OrganizerFrame({ id, current, title, subtitle, children }: { id: string; current: OrganizerTab; title: string; subtitle?: string; children: ReactNode }) {
  const isAuction = useIsAuction(id);
  return (
    <TabFrame role="Organizer" backLabel="Back to Dashboard" backHref="/organizer" title={title} subtitle={subtitle} current={current}
      tabs={TABS.filter((tab) => !tab.auctionOnly || isAuction).map((tab) => ({ key: tab.key, label: tab.label, icon: tab.icon, href: { pathname: tab.path as '/organizer/[id]', params: { id } } }))}>
      {children}
    </TabFrame>
  );
}
