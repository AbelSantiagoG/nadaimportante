import { supabase } from '@/src/lib/supabase';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

export default function Index() {
    const router = useRouter();
    const [checking, setChecking] = useState(true);

    useEffect(() => {
        const check = async () => {
        const url = await Linking.getInitialURL();
        if (url && (url.includes('reset-password') || url.includes('recovery') || url.includes('type=recovery'))) {
            setChecking(false);
            router.replace('/(auth)/reset-password');
            return;
        }
        const { data } = await supabase.auth.getSession();
        const hasSession = !!data.session;
        setChecking(false);
        router.replace(hasSession ? '/(tabs)/tasks' : '/(auth)/sign-in');
        };
        check();
    }, []);

    if (checking) {
        return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <ActivityIndicator />
        </View>
        );
    }

    return null;
}