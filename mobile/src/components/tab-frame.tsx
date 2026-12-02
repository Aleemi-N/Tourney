import { router, type Href } from 'expo-router';
import { Ellipsis, X, type LucideIcon } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PortalShell } from '@/components/shell';
import { Text } from '@/components/text';
import { radius, tint, useTheme } from '@/theme';

export type FrameTabDef = { key: string; label: string; href: Href; icon?: LucideIcon };

/** A portal page with a back link, a title, and its sections as a bar at the bottom of the screen (organizer, owner, admin). */
export function TabFrame({ role, backLabel, backHref, title, subtitle, tabs, current, children }: {
  role: string; backLabel: string; backHref: Href; title: string; subtitle?: string; tabs: FrameTabDef[]; current: string; children: ReactNode;
}) {
  const t = useTheme();
  return (
    <PortalShell role={role} home={false} footer={<BottomTabs tabs={tabs} current={current} />}>
      <View style={{ gap: 2 }}>
        <Pressable accessibilityRole="link" onPress={() => router.replace(backHref)} style={{ minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' }}>
          <Text style={{ color: t.textSecondary, fontSize: 13, fontWeight: '600' }}>← {backLabel}</Text>
        </Pressable>
        <Text accessibilityRole="header" numberOfLines={2} style={{ color: t.text, fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: -0.4 }}>{title}</Text>
        {subtitle ? <Text numberOfLines={1} style={{ color: t.textMuted, fontSize: 13 }}>{subtitle}</Text> : null}
      </View>
      {children}
    </PortalShell>
  );
}

/** Up to five buttons; with more sections, the first four and a "More" button that opens the rest. */
function BottomTabs({ tabs, current }: { tabs: FrameTabDef[]; current: string }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [more, setMore] = useState(false);
  const shown = tabs.length <= 5 ? tabs : tabs.slice(0, 4);
  const rest = tabs.length <= 5 ? [] : tabs.slice(4);
  const inRest = rest.some((tab) => tab.key === current);
  const go = (tab: FrameTabDef) => { setMore(false); if (tab.key !== current) router.replace(tab.href); };

  const item = (key: string, label: string, Icon: LucideIcon | undefined, selected: boolean, onPress: () => void, a11y: string) => (
    <Pressable key={key} accessibilityRole="tab" accessibilityLabel={a11y} accessibilityState={{ selected }} onPress={onPress}
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 56, paddingVertical: 6 }}>
      {Icon ? (
        <View style={{ paddingHorizontal: 14, paddingVertical: 3, borderRadius: 999, backgroundColor: selected ? tint(t.primary, 0.14) : 'transparent' }}>
          <Icon size={20} color={selected ? t.primary : t.textSecondary} />
        </View>
      ) : null}
      <Text numberOfLines={1} style={{ color: selected ? t.primary : t.textSecondary, fontSize: 11, fontWeight: selected ? '800' : '600' }}>{label}</Text>
    </Pressable>
  );

  return (
    <>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', paddingHorizontal: 4, paddingBottom: Math.max(insets.bottom, 4), borderTopWidth: 1, borderTopColor: t.border, backgroundColor: t.surface }}>
        {shown.map((tab) => item(tab.key, tab.label, tab.icon, tab.key === current, () => go(tab), `Go to ${tab.label}`))}
        {rest.length ? item('more', 'More', Ellipsis, inRest || more, () => setMore(true), 'More sections') : null}
      </View>
      <Modal visible={more} transparent animationType="slide" onRequestClose={() => setMore(false)}>
        <Pressable accessibilityLabel="Close" onPress={() => setMore(false)} style={{ flex: 1, backgroundColor: 'rgba(11,16,32,0.45)' }} />
        <View style={{ backgroundColor: t.surface, borderTopLeftRadius: radius['3xl'], borderTopRightRadius: radius['3xl'], padding: 16, paddingBottom: Math.max(insets.bottom, 16) + 8, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text accessibilityRole="header" style={{ color: t.text, fontSize: 17, fontWeight: '800' }}>More</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setMore(false)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <X size={22} color={t.textSecondary} />
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {rest.map((tab) => {
              const selected = tab.key === current;
              const Icon = tab.icon;
              return (
                <Pressable key={tab.key} accessibilityRole="link" accessibilityLabel={`Go to ${tab.label}`} accessibilityState={{ selected }} onPress={() => go(tab)}
                  style={{ flexBasis: '30%', flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 80, padding: 8, borderRadius: radius['2xl'], borderWidth: 1, borderColor: selected ? t.primary : t.border, backgroundColor: selected ? tint(t.primary, 0.08) : t.background }}>
                  {Icon ? <Icon size={20} color={t.primary} /> : null}
                  <Text numberOfLines={1} style={{ color: t.text, fontSize: 13, fontWeight: '700' }}>{tab.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </Modal>
    </>
  );
}
