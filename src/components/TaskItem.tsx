import { T } from '@/src/theme/tokens';
import { shouldShowOverdueBadge } from '@/src/utils/taskHelpers';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

export type TaskStatus =
    | 'pending'
    | 'in_progress'
    | 'completed'
    | 'approved'
    | 'rejected';

export type UiTask = {
    id: string;
    title: string;
    category: string;
    project?: string | null;
    plannedHours?: number;
    statusKey: TaskStatus;
    dueDate: string;
    assigneeName: string;
    /** Descripción (opcional, para detalle) */
    description?: string | null;
    /** Repetición (opcional, para detalle) */
    repeat?: string | null;
    /** Campos adicionales del nuevo flujo */
    actualMinutes?: number | null;
    wasLate?: boolean | null;
    rejectionReason?: string | null;
    startedAt?: string | null;
    completedAt?: string | null;
};

function formatDateShortDE(iso: string) {
    const d = new Date(iso);
    const day = d.getDate();
    const months = ['Jan.', 'Feb.', 'Mär.', 'Apr.', 'Mai', 'Jun.', 'Jul.', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
    return `${day}. ${months[d.getMonth()]}`;
}
    
    
function initials(name: string) {
    if (!name) return '—';
    return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase())
    .join('');
}
    
    
function avatarBg(name: string) {
    const colors = ['#2563EB', '#059669', '#B45309', '#E11D48', '#4F46E5'];
    return colors[(name?.length ?? 0) % colors.length];
}
    
    
function statusStyle(statusKey: TaskStatus) {
    switch (statusKey) {
        case 'pending':
            return { bg: T.status.beginBg, fg: T.status.beginFg, bd: T.status.beginBorder };
        case 'in_progress':
            return { bg: T.status.progressBg, fg: T.status.progressFg, bd: T.status.progressBorder };
        case 'completed':
        case 'approved':
            return { bg: T.status.doneBg, fg: T.status.doneFg, bd: T.status.doneBorder };
        case 'rejected':
        default:
            return { bg: T.muted, fg: T.mutedFg, bd: T.border };
    }
}

export function TaskItem({ task, onPress }: { task: UiTask; onPress: () => void }) {
    const st = statusStyle(task.statusKey);
    const { t } = useTranslation();
    const statusLabel = t(`task.status.${task.statusKey}`);
    const showOverdue = shouldShowOverdueBadge(task, task.wasLate);
    return (
        <Pressable
        onPress={onPress}
        style={{
        paddingVertical: 16,
        paddingHorizontal: 16,
        borderBottomWidth: 1,
        borderBottomColor: T.border,
        backgroundColor: T.card,
        }}
        >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
            {/* Left */}
            <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: T.foreground }} numberOfLines={1}>
            {task.title}
            </Text>
            
            
            {!!task.plannedHours && task.plannedHours > 0 && (
            <View
            style={{
            paddingHorizontal: 8,
            paddingVertical: 2,
            borderRadius: 999,
            backgroundColor: T.muted,
            borderWidth: 1,
            borderColor: T.border,
            }}
            >
            <Text style={{ fontSize: 12, color: T.foreground }}>{task.plannedHours}h</Text>
            </View>
            )}
            {showOverdue && (
            <View
            style={{
            paddingHorizontal: 8,
            paddingVertical: 2,
            borderRadius: 999,
            backgroundColor: '#FEE2E2',
            borderWidth: 1,
            borderColor: '#FCA5A5',
            }}
            >
            <Text style={{ fontSize: 11, color: '#DC2626', fontWeight: '600' }}>{t('task.overdue')}</Text>
            </View>
            )}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 13, color: T.mutedFg }}>{task.category}</Text>


            {!!task.project && (
            <>
            <Text style={{ color: T.border }}>|</Text>
            <Text style={{ fontSize: 13, color: T.mutedFg }} numberOfLines={1}>
            {task.project}
            </Text>
            </>
            )}
            </View>
            </View>


            {/* Right */}
            <View style={{ alignItems: 'flex-end', gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text style={{ fontSize: 13, color: T.mutedFg }}>{formatDateShortDE(task.dueDate)}</Text>


                <View
                style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                backgroundColor: avatarBg(task.assigneeName),
                alignItems: 'center',
                justifyContent: 'center',
                }}
                >
                <Text style={{ color: 'white', fontSize: 11, fontWeight: '700' }}>
                {initials(task.assigneeName)}
                </Text>
                </View>
                </View>


                <View
                    style={{
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: 999,
                        backgroundColor: st.bg,
                        borderWidth: 1,
                        borderColor: st.bd,
                    }}
                >
                <Text style={{ fontSize: 12, color: st.fg, fontWeight: '600' }}>{statusLabel}</Text>
                </View>
            </View>
        </View>
        </Pressable>
    );
}