import { useContentLayout } from '@/src/hooks/useContentLayout';
import { T } from '@/src/theme/tokens';
import { isTaskVisibleInDateRange, isTaskVisibleOnDate } from '@/src/utils/taskHelpers';
import { Feather } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TaskItem, type UiTask } from './TaskItem';

type FilterType = 'all' | 'overdue' | 'today' | 'week' | 'pending' | 'in_progress' | 'completed' | 'rejected';

export function TaskList({
    tasks,
    onTaskSelect,
    onCreateTask,
    showCreateButton = true,
    showAssigneeFilter = false,
    }: {
    tasks: UiTask[];
    onTaskSelect: (t: UiTask) => void;
    onCreateTask: () => void;
    /** false = ocultar FAB + (solo workers); true = admin/manager */
    showCreateButton?: boolean;
    /** true = admin: mostrar filtro por empleado */
    showAssigneeFilter?: boolean;
    }) {
    const { t } = useTranslation();
    const { isWide, maxContentWidth } = useContentLayout();
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState<FilterType>('all');
    const [filterProject, setFilterProject] = useState<string | null>(null);
    const [filterAssignee, setFilterAssignee] = useState<string | null>(null);
    const [filterModalOpen, setFilterModalOpen] = useState(false);

    const insets = useSafeAreaInsets();
    const fabBottom = 30 + Math.max(insets.bottom, 0);

    const filteredTasks = useMemo(() => {
        let result = tasks;

        // Search by task name
        const q = search.trim().toLowerCase();
        if (q) {
          result = result.filter((task) => task.title.toLowerCase().includes(q));
        }

        // Filter by project
        if (filterProject != null) {
          result = result.filter((task) => (task.project ?? '') === filterProject);
        }
        // Filter by assignee (only when set)
        if (filterAssignee != null) {
          result = result.filter((task) => (task.assigneeName ?? '') === filterAssignee);
        }

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const weekFromNow = new Date(today);
        weekFromNow.setDate(weekFromNow.getDate() + 7);

        switch (filter) {
        case 'overdue': {
            const yesterday = new Date(today);
            yesterday.setDate(yesterday.getDate() - 1);
            result = result.filter((task) => {
                if (['completed', 'approved'].includes(task.statusKey)) return false;
                if (task.repeatRule) {
                    const start = new Date(task.dueDate);
                    start.setHours(0, 0, 0, 0);
                    if (start > yesterday) return false;
                    return isTaskVisibleInDateRange(task, start, yesterday);
                }
                const d = new Date(task.dueDate);
                d.setHours(0, 0, 0, 0);
                return d < today;
            });
            break;
        }
        case 'today':
            result = result.filter((task) => {
                if (['completed', 'approved'].includes(task.statusKey)) return false;
                return isTaskVisibleOnDate(task, today);
            });
            break;
        case 'week':
            result = result.filter((task) => {
                if (['completed', 'approved'].includes(task.statusKey)) return false;
                return isTaskVisibleInDateRange(task, today, weekFromNow);
            });
            break;
        }

        return result;
    }, [tasks, search, filter, filterProject, filterAssignee]);

    const filters: { key: FilterType; label: string }[] = [
        { key: 'overdue', label: t('filters.overdue') },
        { key: 'today', label: t('filters.today') },
        { key: 'week', label: t('filters.week') },
    ];

    const uniqueProjects = useMemo(() => {
        const set = new Set<string>();
        tasks.forEach((t) => { if (t.project?.trim()) set.add(t.project.trim()); });
        return Array.from(set).sort();
    }, [tasks]);

    const uniqueAssignees = useMemo(() => {
        const set = new Set<string>();
        tasks.forEach((t) => { if (t.assigneeName?.trim()) set.add(t.assigneeName.trim()); });
        return Array.from(set).sort();
    }, [tasks]);

    const Badge = ({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) => (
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
        <Text style={{ fontSize: 14, color: active ? T.background : T.foreground, fontWeight: '500' }}>
            {label}
        </Text>
        </Pressable>
);

return (
        <View style={{ flex: 1, backgroundColor: T.background, alignItems: isWide ? 'center' : 'stretch' }}>
        <View style={[{ flex: 1, backgroundColor: T.background, width: '100%' }, maxContentWidth != null && { maxWidth: maxContentWidth }]}>
        {/* Search bar */}
        <View style={{ padding: 16, backgroundColor: T.card }}>
            <View
            style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: T.muted,
                borderRadius: 14,
                paddingHorizontal: 12,
                paddingVertical: 10,
            }}
            >
            <Feather name="search" size={18} color={T.mutedFg} />
            <TextInput
                placeholder={t('task.search')}
                placeholderTextColor={T.mutedFg}
                value={search}
                onChangeText={setSearch}
                style={{ marginLeft: 10, flex: 1, color: T.foreground }}
            />
            </View>
        </View>

        {/* Header */}
        <View
            style={{
            paddingHorizontal: 16,
            paddingVertical: 12,
            backgroundColor: T.card,
            borderTopWidth: 1,
            borderTopColor: T.border,
            borderBottomWidth: 1,
            borderBottomColor: T.border,
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            }}
        >
            <Text style={{ fontSize: 20, fontWeight: '700', color: T.foreground }}>
                {t('tabs.tasks')}
            </Text>

            <Pressable
                onPress={() => setFilterModalOpen(true)}
                style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                backgroundColor: T.primary,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 12,
                }}
            >
                <Feather name="sliders" size={16} color={T.primaryFg} />
                <Text style={{ color: T.primaryFg, fontWeight: '700' }}>{t('task.filter')}</Text>
            </Pressable>
        </View>

        {/* Filters */}
        <View
            style={{
            flexDirection: 'row',
            gap: 10,
            paddingHorizontal: 16,
            paddingVertical: 12,
            backgroundColor: T.card,
            borderBottomWidth: 1,
            borderBottomColor: T.border,
            }}
        >
            {filters.map((f) => (
            <Badge
                key={f.key}
                label={f.label}
                active={filter === f.key}
                onPress={() => setFilter(filter === f.key ? 'all' : f.key)}
            />
            ))}
        </View>

        {/* List */}
        <View style={{ flex: 1, backgroundColor: T.card }}>
            {filteredTasks.length === 0 ? (
            <View style={{ height: 160, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: T.mutedFg }}>{t('task.empty')}</Text>
            </View>
            ) : (
            <FlatList
                data={filteredTasks}
                keyExtractor={(item) => item.id}
                renderItem={({ item }) => <TaskItem task={item} onPress={() => onTaskSelect(item)} />}
            />
            )}
        </View>

        {/* Filter modal */}
        <Modal visible={filterModalOpen} transparent animationType="fade">
            <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }} onPress={() => setFilterModalOpen(false)}>
                <Pressable onPress={() => {}} style={{ backgroundColor: T.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: '70%' }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                        <Text style={{ fontSize: 18, fontWeight: '800', color: T.foreground }}>{t('task.filterTitle')}</Text>
                        <Pressable onPress={() => setFilterModalOpen(false)}>
                            <Feather name="x" size={24} color={T.mutedFg} />
                        </Pressable>
                    </View>
                    <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator={false}>
                        <Text style={{ fontSize: 12, color: T.mutedFg, marginBottom: 8, fontWeight: '600' }}>{t('task.filterByProject')}</Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
                            <Pressable
                                onPress={() => setFilterProject(null)}
                                style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: filterProject === null ? T.primary : T.border, backgroundColor: filterProject === null ? T.primary + '20' : T.muted }}
                            >
                                <Text style={{ fontSize: 14, color: filterProject === null ? T.primary : T.foreground, fontWeight: '600' }}>{t('task.filterAll')}</Text>
                            </Pressable>
                            {uniqueProjects.map((name) => (
                                <Pressable
                                    key={name}
                                    onPress={() => setFilterProject(name)}
                                    style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: filterProject === name ? T.primary : T.border, backgroundColor: filterProject === name ? T.primary + '20' : T.muted }}
                                >
                                    <Text style={{ fontSize: 14, color: filterProject === name ? T.primary : T.foreground, fontWeight: '600' }} numberOfLines={1}>{name}</Text>
                                </Pressable>
                            ))}
                        </View>
                        {showAssigneeFilter && (
                            <>
                                <Text style={{ fontSize: 12, color: T.mutedFg, marginBottom: 8, fontWeight: '600' }}>{t('task.filterByAssignee')}</Text>
                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                                    <Pressable
                                        onPress={() => setFilterAssignee(null)}
                                        style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: filterAssignee === null ? T.primary : T.border, backgroundColor: filterAssignee === null ? T.primary + '20' : T.muted }}
                                    >
                                        <Text style={{ fontSize: 14, color: filterAssignee === null ? T.primary : T.foreground, fontWeight: '600' }}>{t('task.filterAll')}</Text>
                                    </Pressable>
                                    {uniqueAssignees.map((name) => (
                                        <Pressable
                                            key={name}
                                            onPress={() => setFilterAssignee(name)}
                                            style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: filterAssignee === name ? T.primary : T.border, backgroundColor: filterAssignee === name ? T.primary + '20' : T.muted }}
                                        >
                                            <Text style={{ fontSize: 14, color: filterAssignee === name ? T.primary : T.foreground, fontWeight: '600' }} numberOfLines={1}>{name}</Text>
                                        </Pressable>
                                    ))}
                                </View>
                            </>
                        )}
                    </ScrollView>
                    <Pressable onPress={() => setFilterModalOpen(false)} style={{ marginTop: 16, backgroundColor: T.primary, paddingVertical: 14, borderRadius: 12, alignItems: 'center' }}>
                        <Text style={{ color: T.primaryFg, fontWeight: '800' }}>{t('task.filterApply')}</Text>
                    </Pressable>
                </Pressable>
            </Pressable>
        </Modal>

        {/* FAB: solo si showCreateButton (admin/manager) */}
        {showCreateButton && (
            <Pressable
                onPress={onCreateTask}
                style={{
                position: 'absolute',
                right: 16,
                bottom: fabBottom,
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
        )}
        </View>
        </View>
    );
}