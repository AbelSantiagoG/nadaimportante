import { useContentLayout } from '@/src/hooks/useContentLayout';
import { useMyRole } from '@/src/hooks/useMyRole';
import i18n from '@/src/i18n';
import { supabase } from '@/src/lib/supabase';
import { T } from '@/src/theme/tokens';
import { Feather } from '@expo/vector-icons';
import { Tabs, useRouter } from 'expo-router';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function TabsLayout() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isWide } = useContentLayout();

  const { loading: roleLoading, isAdmin, isManager, isWorker, error } = useMyRole();
  const canSeeAllTabs = isAdmin || isManager;

  const nextLang = (lng: string) => (lng === 'de' ? 'en' : 'de');
  const langFlag: Record<string, string> = { de: '🇩🇪', en: '🇺🇸' };

  const bottomPad = Math.max(insets.bottom, 10);

  const LanguageButton = () => (
    <Pressable
      onPress={() => i18n.changeLanguage(nextLang(i18n.language))}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.35)',
        backgroundColor: 'rgba(255,255,255,0.15)',
        marginRight: 10,
      }}
      hitSlop={12}
    >
      <Text style={{ fontSize: 16, color: '#FFFFFF', fontWeight: '600' }}>
        {langFlag[i18n.language] ?? '🌐'}
      </Text>
    </Pressable>
  );

  const SignOutButton = () => (
    <Pressable
      onPress={async () => {
        await supabase.auth.signOut();
        router.replace('/(auth)/sign-in');
      }}
      style={{
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: 'rgba(255,255,255,0.2)',
        marginRight: 4,
      }}
      hitSlop={12}
    >
      <Feather name="log-out" size={18} color="#FFFFFF" />
    </Pressable>
  );

  // ✅ IMPORTANTE: loader OUTSIDE Tabs
  if (roleLoading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  if (error) {
    console.log('useMyRole error:', error);
  }

  // Worker: una sola vista (tasks), sin barra de tabs ni navegación a due/overview
  const isWorkerOnly = isWorker && !isAdmin && !isManager;

  return (
    <Tabs
      screenOptions={{
        headerShown: true,
        headerStyle: {
          backgroundColor: T.primary,
        },
        headerTitleStyle: {
          color: '#FFFFFF',
          fontSize: 18,
          fontWeight: '700',
        },
        headerTintColor: '#FFFFFF',
        headerTitleAlign: 'left',
        tabBarStyle: isWorkerOnly
          ? { display: 'none', height: 0 }
          : {
              height: 56 + bottomPad,
              paddingTop: 6,
              paddingBottom: bottomPad,
              borderTopWidth: 0,
              backgroundColor: T.primary,
              ...(isWide && { paddingHorizontal: 24 }),
            },
        tabBarActiveTintColor: T.primaryFg,
        tabBarInactiveTintColor: 'rgba(255,255,255,0.65)',
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
          letterSpacing: 0.6,
        },
        tabBarItemStyle: {
          paddingVertical: 2,
        },
        headerRight: () => (
          <>
            <LanguageButton />
            <SignOutButton />
          </>
        ),
        sceneStyle: {
          backgroundColor: T.background,
          flex: 1,
        },
      }}
      initialRouteName="tasks"
    >
      <Tabs.Screen
        name="tasks"
        options={{
          title: t('tabs.tasks'),
          tabBarLabel: t('tabs.tasks'),
          tabBarIcon: ({ color, size }) => <Feather name="check-square" color={color} size={size ?? 22} />,
        }}
      />

      {/* due y stats: solo admin/manager */}
      <Tabs.Screen
        name="due"
        options={{
          title: t('tabs.due'),
          tabBarLabel: t('tabs.due'),
          tabBarIcon: ({ color, size }) => <Feather name="calendar" color={color} size={size ?? 22} />,
        }}
        redirect={!canSeeAllTabs}
      />

      <Tabs.Screen
        name="stats"
        options={{
          title: t('tabs.stats'),
          tabBarLabel: t('tabs.stats'),
          tabBarIcon: ({ color, size }) => <Feather name="bar-chart-2" color={color} size={size ?? 22} />,
        }}
        redirect={!canSeeAllTabs}
      />

      <Tabs.Screen
      name="admin-users"
      options={{
        title: t('tabs.users'),
        tabBarLabel: t('tabs.users'),
        tabBarIcon: ({ color, size }) => <Feather name="users" color={color} size={size ?? 22} />,
      }}
      redirect={!isAdmin} 
    />

    </Tabs>
  );
}
