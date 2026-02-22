import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/src/lib/supabase';

export default function Index() {
    const router = useRouter();
    const [checking, setChecking] = useState(true);

    useEffect(() => {
        const check = async () => {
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