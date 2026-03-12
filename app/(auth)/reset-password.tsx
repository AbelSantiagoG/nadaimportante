import { supabase } from '@/src/lib/supabase';
import { T } from '@/src/theme/tokens';
import { Feather } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';

/** Parsea access_token y refresh_token del fragment (#...) o de query (?...) de la URL del deep link */
function getTokensFromUrl(url: string): { access_token?: string; refresh_token?: string } {
  try {
    const hashPart = url.includes('#') ? url.split('#')[1] : '';
    const queryPart = url.includes('?') ? url.split('?')[1]?.split('#')[0] ?? '' : '';
    const params = new URLSearchParams(hashPart || queryPart);
    const access_token = params.get('access_token') ?? undefined;
    const refresh_token = params.get('refresh_token') ?? undefined;
    return { access_token, refresh_token };
  } catch {
    return {};
  }
}

export default function ResetPasswordScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [settingSession, setSettingSession] = useState(true);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const tryCreateSessionFromUrl = useCallback(async (url: string) => {
    const { access_token, refresh_token } = getTokensFromUrl(url);
    if (!access_token || !refresh_token) return false;
    const { error } = await supabase.auth.setSession({ access_token, refresh_token });
    return !error;
  }, []);

  useEffect(() => {
    let mounted = true;

    const run = async () => {
      const url = await Linking.getInitialURL();
      if (url && (url.includes('reset-password') || url.includes('recovery') || url.includes('access_token'))) {
        const ok = await tryCreateSessionFromUrl(url);
        if (mounted) setHasRecoverySession(ok);
      }
      if (mounted) setSettingSession(false);
    };

    run();

    const sub = Linking.addEventListener('url', async (e) => {
      if (e?.url && (e.url.includes('reset-password') || e.url.includes('recovery') || e.url.includes('access_token'))) {
        const ok = await tryCreateSessionFromUrl(e.url);
        if (mounted) setHasRecoverySession(ok);
      }
    });

    return () => {
      mounted = false;
      sub.remove();
    };
  }, [tryCreateSessionFromUrl]);

  const onSubmit = async () => {
    const p = password.trim();
    const c = confirmPassword.trim();
    if (p.length < 6) {
      Alert.alert(t('auth.error'), t('users.placeholderPassword') || 'Min. 6 characters');
      return;
    }
    if (p !== c) {
      Alert.alert(t('auth.error'), t('resetPassword.mismatch'));
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password: p });
    setLoading(false);
    if (error) {
      Alert.alert(t('auth.error'), error.message);
      return;
    }
    Alert.alert('', t('resetPassword.success'));
    router.replace('/(tabs)/tasks');
  };

  if (settingSession) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={T.primary} />
        <Text style={[styles.hint, { color: T.mutedFg, marginTop: 12 }]}>{t('resetPassword.checking')}</Text>
      </View>
    );
  }

  if (!hasRecoverySession) {
    return (
      <View style={styles.centered}>
        <Text style={[styles.title, { color: T.foreground }]}>{t('auth.forgotTitle')}</Text>
        <Text style={[styles.hint, { color: T.mutedFg, marginTop: 8, textAlign: 'center', paddingHorizontal: 24 }]}>
          {t('resetPassword.openLink')}
        </Text>
        <Pressable onPress={() => router.replace('/(auth)/sign-in')} style={[styles.btn, { backgroundColor: T.primary, marginTop: 24 }]}>
          <Text style={[styles.btnText, { color: T.primaryFg }]}>{t('resetPassword.backToSignIn')}</Text>
        </Pressable>
      </View>
    );
  }

  const canSubmit = password.trim().length >= 6 && confirmPassword.trim() === password.trim();

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.card, { backgroundColor: T.card, borderColor: T.border }]}>
        <Text style={[styles.kicker, { color: T.primary }]}>{t('auth.forgotTitle')}</Text>
        <Text style={[styles.label, { color: T.mutedFg }]}>{t('resetPassword.newPassword')}</Text>
        <View style={[styles.inputWrap, { backgroundColor: T.muted, borderColor: T.border }]}>
          <Feather name="lock" size={16} color={T.mutedFg} />
          <TextInput
            style={[styles.input, { color: T.foreground }]}
            placeholder={t('resetPassword.placeholder')}
            placeholderTextColor={T.mutedFg}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
          />
          <Pressable onPress={() => setShowPassword((s) => !s)} style={styles.eyeBtn} hitSlop={10}>
            <Feather name={showPassword ? 'eye-off' : 'eye'} size={16} color={T.mutedFg} />
          </Pressable>
        </View>
        <Text style={[styles.label, { color: T.mutedFg, marginTop: 14 }]}>{t('resetPassword.confirm')}</Text>
        <View style={[styles.inputWrap, { backgroundColor: T.muted, borderColor: T.border }]}>
          <Feather name="lock" size={16} color={T.mutedFg} />
          <TextInput
            style={[styles.input, { color: T.foreground }]}
            placeholder={t('resetPassword.placeholder')}
            placeholderTextColor={T.mutedFg}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
          />
        </View>
        <Pressable
          onPress={onSubmit}
          disabled={loading || !canSubmit}
          style={[styles.btn, { backgroundColor: canSubmit && !loading ? T.primary : T.muted, borderColor: canSubmit && !loading ? T.primary : T.border, marginTop: 20 }]}
        >
          {loading ? (
            <ActivityIndicator color={T.foreground} />
          ) : (
            <Text style={[styles.btnText, { color: canSubmit && !loading ? T.primaryFg : T.mutedFg }]}>{t('resetPassword.submit')}</Text>
          )}
        </Pressable>
      </View>
      <Pressable onPress={() => router.replace('/(auth)/sign-in')} style={styles.backBtn}>
        <Text style={[styles.backText, { color: T.primary }]}>{t('resetPassword.backToSignIn')}</Text>
      </Pressable>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.background, justifyContent: 'center', padding: 24 },
  centered: { flex: 1, backgroundColor: T.background, justifyContent: 'center', alignItems: 'center', padding: 24 },
  card: { borderRadius: 16, borderWidth: 1, padding: 24, maxWidth: 420, alignSelf: 'center', width: '100%' },
  kicker: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, marginBottom: 16 },
  title: { fontSize: 20, fontWeight: '800' },
  label: { fontSize: 13, marginBottom: 6 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 4 },
  input: { flex: 1, paddingVertical: 12, paddingHorizontal: 10, fontSize: 16 },
  eyeBtn: { padding: 8 },
  btn: { paddingVertical: 14, borderRadius: 14, alignItems: 'center', borderWidth: 1 },
  btnText: { fontSize: 16, fontWeight: '800' },
  hint: { fontSize: 14 },
  backBtn: { alignSelf: 'center', marginTop: 20 },
  backText: { fontSize: 14, fontWeight: '700' },
});
