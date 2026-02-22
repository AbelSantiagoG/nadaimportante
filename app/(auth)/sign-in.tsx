import { supabase } from '@/src/lib/supabase';
import { T } from '@/src/theme/tokens';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function SignInScreen() {
    const { t, i18n } = useTranslation();
    const insets = useSafeAreaInsets();
    const router = useRouter();
    
    const nextLang = (lng: string) => (lng === 'de' ? 'en' : lng === 'en' ? 'es' : 'de');
    const langFlag: Record<string, string> = { de: '🇩🇪', en: '🇺🇸', es: '🇨🇴' };

    const onToggleLang = () => {
        i18n.changeLanguage(nextLang(i18n.language));
    };
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');

    const [showPassword, setShowPassword] = useState(false);
    const [rememberMe, setRememberMe] = useState(false);

    const [loading, setLoading] = useState(false);

    const canSubmit = useMemo(() => email.trim().length > 0 && password.trim().length > 0, [email, password]);

    const onSignIn = async () => {
        const e = email.trim();

        if (!e || !password.trim()) {
        Alert.alert(t('auth.error'), t('auth.fillAll'));
        return;
        }

        setLoading(true);
        const { error } = await supabase.auth.signInWithPassword({
        email: e,
        password,
        });
        setLoading(false);

        if (error) {
        Alert.alert(t('auth.error'), error.message);
        return;
        }

        router.replace('/(tabs)/tasks');
    };

    const onForgotPassword = async () => {
        const e = email.trim();
        if (!e) {
        Alert.alert(t('auth.forgotTitle'), t('auth.forgotHint'));
        return;
        }

        setLoading(true);
        const { error } = await supabase.auth.resetPasswordForEmail(e, {
        redirectTo: 'taskmanager://reset-password',
        });
        setLoading(false);

        if (error) {
        Alert.alert(t('auth.error'), error.message);
        return;
        }

        Alert.alert(t('auth.forgotTitle'), t('auth.forgotSent'));
    };

    return (
        <KeyboardAvoidingView style={{ flex: 1, backgroundColor: T.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flex: 1, backgroundColor: T.background }}>
            {/* Header */}
            <View style={[styles.header, { backgroundColor: T.primary, paddingTop: insets.top + 16 }]}>
            <Pressable onPress={onToggleLang} style={[styles.langBtn, { top: insets.top + 8 }]} hitSlop={10}>
                <Text style={{ fontSize: 18 }}>{langFlag[i18n.language] ?? '🌐'}</Text>
            </Pressable>
            <View style={styles.headerInner}>
                <View style={[styles.logoBox, { backgroundColor: 'rgba(255,255,255,0.12)' }]}>
                <Feather name="clipboard" size={28} color={T.primaryFg} />
                </View>

                <Text style={[styles.h1, { color: T.primaryFg }]}>{t('auth.appTitle')}</Text>
                <Text style={[styles.sub, { color: 'rgba(255,255,255,0.85)' }]}>{t('auth.subtitle')}</Text>
            </View>
            </View>

            {/* Form area */}
            <View style={styles.formArea}>
            <View style={[styles.card, { backgroundColor: T.card, borderColor: T.border }]}>
                <Text style={[styles.kicker, { color: T.primary }]}>{t('auth.kicker')}</Text>

                {/* Email */}
                <Text style={[styles.label, { color: T.mutedFg }]}>{t('auth.email')}</Text>
                <View style={[styles.inputWrap, { backgroundColor: T.muted, borderColor: T.border }]}>
                <Feather name="mail" size={16} color={T.mutedFg} />
                <TextInput
                    style={[styles.input, { color: T.foreground }]}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    value={email}
                    onChangeText={setEmail}
                    placeholder={t('auth.emailPlaceholder')}
                    placeholderTextColor={T.mutedFg}
                />
                </View>

                {/* Password */}
                <Text style={[styles.label, { color: T.mutedFg, marginTop: 14 }]}>{t('auth.password')}</Text>
                <View style={[styles.inputWrap, { backgroundColor: T.muted, borderColor: T.border }]}>
                <Feather name="lock" size={16} color={T.mutedFg} />
                <TextInput
                    style={[styles.input, { color: T.foreground, paddingRight: 36 }]}
                    secureTextEntry={!showPassword}
                    value={password}
                    onChangeText={setPassword}
                    placeholder={t('auth.passwordPlaceholder')}
                    placeholderTextColor={T.mutedFg}
                />

                <Pressable
                    onPress={() => setShowPassword((s) => !s)}
                    style={styles.eyeBtn}
                    hitSlop={10}
                    accessibilityLabel={t('auth.togglePassword')}
                >
                    <Feather name={showPassword ? 'eye-off' : 'eye'} size={16} color={T.mutedFg} />
                </Pressable>
                </View>

                {/* Error spot could go here later */}

                {/* Remember me */}
                <View style={styles.rowBetween}>
                <Pressable onPress={() => setRememberMe((v) => !v)} style={styles.row} hitSlop={10}>
                    <View
                    style={[
                        styles.checkbox,
                        {
                        borderColor: rememberMe ? T.primary : T.border,
                        backgroundColor: rememberMe ? T.primary : 'transparent',
                        },
                    ]}
                    >
                    {rememberMe ? <Feather name="check" size={14} color={T.primaryFg} /> : null}
                    </View>
                    <Text style={[styles.remember, { color: T.mutedFg }]}>{t('auth.remember')}</Text>
                </Pressable>

                {/* (Opcional) aquí podría ir un link de ayuda */}
                </View>

                {/* Submit */}
                <Pressable
                onPress={onSignIn}
                disabled={loading || !canSubmit}
                style={[
                    styles.btn,
                    {
                    backgroundColor: loading || !canSubmit ? T.muted : T.primary,
                    borderColor: loading || !canSubmit ? T.border : T.primary,
                    },
                ]}
                >
                {loading ? (
                    <ActivityIndicator color={loading || !canSubmit ? T.mutedFg : T.primaryFg} />
                ) : (
                    <Text style={[styles.btnText, { color: loading || !canSubmit ? T.mutedFg : T.primaryFg }]}>
                    {t('auth.button')}
                    </Text>
                )}
                </Pressable>
            </View>

            {/* Forgot password */}
            <Pressable onPress={onForgotPassword} style={styles.forgotBtn} hitSlop={10}>
                <Text style={[styles.forgotText, { color: T.primary }]}>{t('auth.forgot')}</Text>
            </Pressable>
            <Text style={[styles.termsOutside, { color: T.mutedFg }]}>
                {t('auth.terms')}
            </Text>
            </View>
        </View>
        </KeyboardAvoidingView>
    );
    }

const styles = StyleSheet.create({
    header: {
        paddingBottom: 34,
        paddingHorizontal: 16,
    },
    headerInner: {
        maxWidth: 420,
        alignSelf: 'center',
        alignItems: 'center',
        gap: 8,
    },
    logoBox: {
        height: 64,
        width: 64,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 2,
    },
    h1: {
        fontSize: 22,
        fontWeight: '800',
    },
    sub: {
        fontSize: 13,
    },
    formArea: {
        flex: 1,
        paddingHorizontal: 16,
        marginTop: -8,     
        paddingBottom: 24, 
    },
    card: {
        maxWidth: 420,
        alignSelf: 'center',
        width: '100%',
        borderRadius: 18,
        borderWidth: 1,
        padding: 16,
    },
    kicker: {
        fontSize: 11,
        fontWeight: '800',
        letterSpacing: 1,
        marginBottom: 14,
        textTransform: 'uppercase',
    },
    label: {
        fontSize: 11,
        fontWeight: '700',
        marginBottom: 8,
    },
    inputWrap: {
        borderWidth: 1,
        borderRadius: 14,
        paddingHorizontal: 12,
        paddingVertical: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    input: {
        flex: 1,
        fontSize: 14,
    },
    eyeBtn: {
        position: 'absolute',
        right: 10,
        top: 10,
        padding: 6,
    },
    rowBetween: {
        marginTop: 14,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    checkbox: {
        width: 20,
        height: 20,
        borderRadius: 6,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    remember: {
        fontSize: 13,
    },
    btn: {
        marginTop: 16,
        paddingVertical: 13,
        borderRadius: 14,
        alignItems: 'center',
        borderWidth: 1,
    },
    btnText: {
        fontSize: 15,
        fontWeight: '800',
    },
    forgotBtn: {
        marginTop: 14,
        alignSelf: 'center',
    },
    forgotText: {
        fontSize: 13,
        fontWeight: '700',
    },
    langBtn: {
        position: 'absolute',
        right: 16,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.35)',
        backgroundColor: 'rgba(255,255,255,0.12)',
    },
    langText: {
        fontWeight: '900',
        letterSpacing: 0.8,
        fontSize: 12,
    },
    termsOutside: {
        marginTop: 10,
        alignSelf: 'center',
        textAlign: 'center',
        fontSize: 13,
        lineHeight: 18,
        maxWidth: 340,
    },
});