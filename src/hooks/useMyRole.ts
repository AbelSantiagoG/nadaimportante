// src/hooks/useMyRole.ts
import * as React from 'react';
import { supabase } from '@/src/lib/supabase';

type RoleState = {
    loading: boolean;
    isAdmin: boolean;
    isManager: boolean;
    isWorker: boolean;
    error?: string | null;
};

export function useMyRole(): RoleState {
    const [state, setState] = React.useState<RoleState>({
        loading: true,
        isAdmin: false,
        isManager: false,
        isWorker: false,
        error: null,
    });

    React.useEffect(() => {
        let alive = true;

        const run = async () => {
        const [adminRes, managerRes, workerRes] = await Promise.all([
            supabase.rpc('has_perm_role', { role_key: 'admin' }),
            supabase.rpc('has_perm_role', { role_key: 'manager' }),
            supabase.rpc('has_perm_role', { role_key: 'worker' }),
        ]);

        if (!alive) return;

        const err =
            adminRes.error?.message ||
            managerRes.error?.message ||
            workerRes.error?.message ||
            null;

        setState({
            loading: false,
            isAdmin: adminRes.data === true,
            isManager: managerRes.data === true,
            isWorker: workerRes.data === true,
            error: err,
        });
        };

        run();

        return () => {
        alive = false;
        };
    }, []);

    return state;
}
