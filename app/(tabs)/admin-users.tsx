import { useContentLayout } from '@/src/hooks/useContentLayout';
import { supabase } from '@/src/lib/supabase';
import { T } from '@/src/theme/tokens';
import { Feather } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ActivityIndicator,
    Alert,
    FlatList,
    Pressable,
    RefreshControl,
    Text,
    TextInput,
    View,
} from 'react-native';

type RoleKey = 'admin' | 'manager' | 'worker';

type UserRow = {
  id: string;
  full_name: string | null;
  // si algún usuario tiene más de un rol, lo mostramos como string "admin, worker"
  roles: string; // 'admin' | 'manager' | 'worker' | '—' | 'admin, worker'
};

export default function AdminUsersScreen() {
  const { t } = useTranslation();
  const { isWide, maxContentWidth } = useContentLayout();
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserRow[]>([]);

  // modal simple (sin componente aparte)
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [roleKey, setRoleKey] = useState<RoleKey>('worker');
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const canCreate = useMemo(() => {
    return (
      fullName.trim().length >= 2 &&
      email.trim().includes('@') &&
      password.length >= 6
    );
  }, [fullName, email, password]);

  const loadUsers = useCallback(async (showRefreshIndicator = false) => {
    if (showRefreshIndicator) setRefreshing(true);
    else setLoading(true);

    const { data, error } = await supabase.functions.invoke('admin-list-users');

    if (error) {
      console.log('load users error', error);
      setUsers([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const res = data as { ok?: boolean; users?: UserRow[]; message?: string } | null;
    if (!res?.ok || !Array.isArray(res.users)) {
      setUsers([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const { data: { user: me } } = await supabase.auth.getUser();
    const myId = me?.id ?? null;
    const mapped: UserRow[] = myId
      ? res.users.filter((u) => u.id !== myId)
      : res.users;

    setUsers(mapped);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const createUser = async () => {
    if (!email.trim() || !password || !fullName.trim() || !roleKey) {
      Alert.alert(t('users.error'), t('users.fillAll'));
      return;
    }
  
    setCreating(true);
    try {
      // Usar el cliente Supabase: envía la sesión actual (JWT) automáticamente y evita problemas de token
      const roleToCreate = roleKey === 'admin' ? 'worker' : roleKey;
      const { data, error } = await supabase.functions.invoke('admin-create-user', {
        body: {
          email: email.trim().toLowerCase(),
          password,
          full_name: fullName.trim(),
          role_key: roleToCreate,
        },
      });

      if (error) {
        console.log('create user error', error);
        Alert.alert(t('users.error'), error.message ?? t('users.errorCallingFunction'));
        return;
      }

      const res = data as { ok?: boolean; message?: string } | null;
      if (!res?.ok) {
        Alert.alert(t('users.error'), res?.message ?? t('users.createUserFailed'));
        return;
      }
  
      Alert.alert(t('users.success'), t('users.userCreated'));
      setOpen(false);
      setFullName('');
      setEmail('');
      setPassword('');
      setRoleKey('worker');
      await loadUsers(true);
    } finally {
      setCreating(false);
    }
  };

  const deleteUser = useCallback(
    async (user: UserRow) => {
      const { data: { user: me } } = await supabase.auth.getUser();
      if (me?.id === user.id) {
        Alert.alert(t('users.notAllowed'), t('users.cannotDeleteSelf'));
        return;
      }
      const userName = user.full_name?.trim() || t('users.thisUser');
      Alert.alert(
        t('users.deleteUserTitle'),
        t('users.deleteUserConfirm', { name: userName }),
        [
          { text: t('users.cancel'), style: 'cancel' },
          {
            text: t('users.delete'),
            style: 'destructive',
            onPress: async () => {
              setDeletingId(user.id);
              try {
                const { data, error } = await supabase.functions.invoke('admin-delete-user', {
                  body: { user_id: user.id },
                });
                if (error) {
                  Alert.alert(t('users.error'), error.message ?? t('users.errorDeleting'));
                  return;
                }
                const res = data as { ok?: boolean; message?: string } | null;
                if (!res?.ok) {
                  Alert.alert(t('users.error'), res?.message ?? t('users.deleteFailed'));
                  return;
                }
                await loadUsers(true);
              } finally {
                setDeletingId(null);
              }
            },
          },
        ]
      );
    },
    [loadUsers, t]
  );

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: T.background }}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: T.background, alignItems: isWide ? 'center' : 'stretch' }}>
      <View style={[{ flex: 1, width: '100%' }, maxContentWidth != null && { maxWidth: maxContentWidth }]}>
      <FlatList
        data={users}
        keyExtractor={(x) => x.id}
        contentContainerStyle={{ paddingBottom: 120 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadUsers(true)} />
        }
        renderItem={({ item }) => (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: T.card,
              borderBottomWidth: 1,
              borderBottomColor: T.border,
              paddingHorizontal: 16,
              paddingVertical: 14,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ color: T.foreground, fontWeight: '800', fontSize: 16 }}>
                {item.full_name ?? t('users.noName')}
              </Text>
              <Text style={{ color: T.mutedFg, marginTop: 4 }}>Rol: {item.roles}</Text>
              <Text style={{ color: T.mutedFg, marginTop: 2, fontSize: 12 }}>ID: {item.id}</Text>
            </View>
            <Pressable
              onPress={() => deleteUser(item)}
              disabled={deletingId === item.id}
              style={{
                padding: 10,
                borderRadius: 10,
                backgroundColor: deletingId === item.id ? T.muted : 'transparent',
              }}
            >
              <Feather
                name="trash-2"
                size={20}
                color={deletingId === item.id ? T.mutedFg : '#dc2626'}
              />
            </Pressable>
          </View>
        )}
        ListEmptyComponent={
          <View style={{ height: 180, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: T.mutedFg }}>{t('users.empty')}</Text>
          </View>
        }
      />

      </View>
      {/* FAB */}
      <Pressable
        onPress={() => setOpen(true)}
        style={{
          position: 'absolute',
          right: 16,
          bottom: 30,
          width: 56,
          height: 56,
          borderRadius: 28,
          backgroundColor: T.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Feather name="plus" size={24} color={T.primaryFg} />
      </Pressable>

      {/* Modal simple inline */}
      {open && (
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.35)',
            justifyContent: 'flex-end',
          }}
        >
          <View
            style={{
              backgroundColor: T.card,
              borderTopLeftRadius: 22,
              borderTopRightRadius: 22,
              padding: 16,
              borderTopWidth: 1,
              borderTopColor: T.border,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ fontSize: 18, fontWeight: '900', color: T.foreground }}>{t('users.createUserTitle')}</Text>
              <Pressable onPress={() => setOpen(false)} style={{ padding: 6 }}>
                <Feather name="x" size={22} color={T.mutedFg} />
              </Pressable>
            </View>

            <View style={{ marginTop: 12, gap: 10 }}>
              <Field label={t('users.name')} value={fullName} onChangeText={setFullName} placeholder={t('users.placeholderName')} />
              <Field label={t('users.email')} value={email} onChangeText={setEmail} placeholder={t('users.placeholderEmail')} />
              <Field label={t('users.password')} value={password} onChangeText={setPassword} placeholder={t('users.placeholderPassword')} secure />

              <Text style={{ color: T.mutedFg, fontWeight: '800', marginTop: 6 }}>{t('users.role')}</Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <RoleChip label={t('users.roleWorker')} active={roleKey === 'worker'} onPress={() => setRoleKey('worker')} />
                <RoleChip label={t('users.roleManager')} active={roleKey === 'manager'} onPress={() => setRoleKey('manager')} />
              </View>

              <Pressable
                onPress={createUser}
                disabled={!canCreate || creating}
                style={{
                  marginTop: 12,
                  backgroundColor: !canCreate || creating ? T.muted : T.primary,
                  borderRadius: 14,
                  paddingVertical: 12,
                  alignItems: 'center',
                  borderWidth: 1,
                  borderColor: !canCreate || creating ? T.border : T.primary,
                }}
              >
                <Text style={{ color: !canCreate || creating ? T.mutedFg : T.primaryFg, fontWeight: '900' }}>
                  {creating ? t('users.creating') : t('users.create')}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secure,
}: {
  label: string;
  value: string;
  onChangeText: (s: string) => void;
  placeholder: string;
  secure?: boolean;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: T.mutedFg, fontWeight: '800' }}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={T.mutedFg}
        secureTextEntry={!!secure}
        autoCapitalize="none"
        style={{
          backgroundColor: T.muted,
          borderWidth: 1,
          borderColor: T.border,
          borderRadius: 12,
          paddingHorizontal: 12,
          paddingVertical: 10,
          color: T.foreground,
        }}
      />
    </View>
  );
}

function RoleChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: active ? T.foreground : T.border,
        backgroundColor: active ? T.foreground : 'transparent',
      }}
    >
      <Text style={{ color: active ? T.background : T.foreground, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  );
}
