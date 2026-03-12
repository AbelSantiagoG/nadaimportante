import type { TaskStatus, UiTask } from '@/src/components/TaskItem';
import { statusStyle } from '@/src/components/TaskItem';
import { useContentLayout } from '@/src/hooks/useContentLayout';
import { useMyRole } from '@/src/hooks/useMyRole';
import { supabase } from '@/src/lib/supabase';
import { T } from '@/src/theme/tokens';
import { Feather } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Share, Text, View } from 'react-native';

type RelName = { name: string } | { name: string }[] | null;

type DbTaskRow = {
  id: string;
  title: string;
  status: TaskStatus;
  due_at: string;
  categories: RelName;
  departments: RelName;
};

function relName(r: RelName): string | null {
  if (!r) return null;
  return Array.isArray(r) ? (r[0]?.name ?? null) : r.name ?? null;
}

const STATUS_ORDER: TaskStatus[] = ['pending', 'in_progress', 'completed', 'approved', 'rejected'];

function BarRow({
  label,
  count,
  total,
  color,
}: {
  label: string;
  count: number;
  total: number;
  color: string;
}) {
  const pct = total > 0 ? (count / total) * 100 : 0;
  return (
    <View style={{ marginBottom: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
        <Text style={{ fontSize: 13, color: T.foreground, fontWeight: '500' }} numberOfLines={1}>
          {label}
        </Text>
        <Text style={{ fontSize: 13, color: T.mutedFg, fontWeight: '600' }}>
          {count} {total > 0 ? `(${pct.toFixed(0)}%)` : ''}
        </Text>
      </View>
      <View style={{ height: 8, backgroundColor: T.muted, borderRadius: 4, overflow: 'hidden' }}>
        <View
          style={{
            height: '100%',
            width: `${pct}%`,
            backgroundColor: color,
            borderRadius: 4,
          }}
        />
      </View>
    </View>
  );
}

export default function StatsScreen() {
  const { t } = useTranslation();
  const { maxContentWidth, isWide } = useContentLayout();
  const { isAdmin, isManager, loading: roleLoading } = useMyRole();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tasks, setTasks] = useState<UiTask[]>([]);

  const load = useCallback(async () => {
    const query = supabase
      .from('tasks')
      .select('id, title, status, due_at, categories(name), departments(name)')
      .order('due_at', { ascending: false })
      .limit(500);

    const { data, error } = await query;

    if (error) {
      console.log('stats load error', error);
      setTasks([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const rows = (data ?? []) as DbTaskRow[];
    const mapped: UiTask[] = rows.map((x) => ({
      id: x.id,
      title: x.title,
      category: relName(x.categories) ?? '—',
      project: relName(x.departments),
      statusKey: x.status,
      dueDate: x.due_at ?? '',
      assigneeName: '—',
    }));

    setTasks(mapped);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    if (!roleLoading && (isAdmin || isManager)) load();
  }, [roleLoading, isAdmin, isManager, load]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load();
  }, [load]);

  const total = tasks.length;
  const byStatus: Record<TaskStatus, number> = {
    pending: 0,
    in_progress: 0,
    completed: 0,
    approved: 0,
    rejected: 0,
  };
  tasks.forEach((tk) => {
    if (tk.statusKey in byStatus) byStatus[tk.statusKey]++;
  });

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const overdueCount = tasks.filter((tk) => {
    const d = new Date(tk.dueDate);
    d.setHours(0, 0, 0, 0);
    return d < today && ['pending', 'in_progress', 'rejected'].includes(tk.statusKey);
  }).length;

  const byProject: Record<string, number> = {};
  tasks.forEach((task) => {
    const key = task.project?.trim() || t('stats.noProject');
    byProject[key] = (byProject[key] ?? 0) + 1;
  });
  const projectEntries = Object.entries(byProject).sort((a, b) => b[1] - a[1]).slice(0, 10);

  const byCategory: Record<string, number> = {};
  tasks.forEach((task) => {
    const key = task.category?.trim() || t('stats.noCategory');
    byCategory[key] = (byCategory[key] ?? 0) + 1;
  });
  const categoryEntries = Object.entries(byCategory).sort((a, b) => b[1] - a[1]).slice(0, 10);

  const completedCount = byStatus.completed + byStatus.approved;

  const buildCsv = useCallback(() => {
    const rows: string[][] = [];
    const esc = (v: string) => (v.includes(',') || v.includes('"') ? `"${v.replace(/"/g, '""')}"` : v);
    rows.push([t('stats.totalTasks'), String(total)]);
    rows.push([t('stats.completed'), String(completedCount)]);
    rows.push([t('stats.overdue'), String(overdueCount)]);
    rows.push([]);
    rows.push([t('stats.byStatus'), '', '']);
    STATUS_ORDER.forEach((s) => {
      const pct = total > 0 ? ((byStatus[s] / total) * 100).toFixed(1) : '0';
      rows.push([t(`task.status.${s}`), String(byStatus[s]), `${pct}%`]);
    });
    rows.push([]);
    rows.push([t('stats.byProject'), '', '']);
    projectEntries.forEach(([name, count]) => {
      const pct = total > 0 ? ((count / total) * 100).toFixed(1) : '0';
      rows.push([esc(name), String(count), `${pct}%`]);
    });
    rows.push([]);
    rows.push([t('stats.byCategory'), '', '']);
    categoryEntries.forEach(([name, count]) => {
      const pct = total > 0 ? ((count / total) * 100).toFixed(1) : '0';
      rows.push([esc(name), String(count), `${pct}%`]);
    });
    return rows.map((r) => r.join(',')).join('\n');
  }, [t, total, completedCount, overdueCount, byStatus, projectEntries, categoryEntries]);

  const onExport = useCallback(async () => {
    try {
      const csv = '\uFEFF' + buildCsv();
      const canShare = await Share.share({
        message: csv,
        title: t('stats.exportExcel'),
      });
      if (canShare.action === Share.sharedAction) {
        Alert.alert('', t('stats.exportSuccess'));
      }
    } catch (e) {
      console.warn('Export error', e);
      Alert.alert(t('createTask.error'), t('stats.exportError'));
    }
  }, [buildCsv, t]);

  if (roleLoading || (!isAdmin && !isManager)) {
    return (
      <View style={{ flex: 1, backgroundColor: T.background, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: T.background, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  const contentMaxWidth = maxContentWidth ?? 480;
  const chartSectionStyle = { backgroundColor: T.card, borderRadius: 12, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: T.border, flex: 1, minWidth: isWide ? 260 : undefined };

  return (
    <View style={{ flex: 1, backgroundColor: T.background, alignItems: isWide ? 'center' : 'stretch' }}>
      <ScrollView
        style={{ flex: 1, width: '100%' }}
        contentContainerStyle={{
          padding: 16,
          paddingBottom: 32,
          maxWidth: contentMaxWidth,
          alignSelf: 'center',
          width: '100%',
        }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <Pressable
          onPress={onExport}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            alignSelf: 'flex-end',
            gap: 8,
            marginBottom: 16,
            paddingVertical: 10,
            paddingHorizontal: 16,
            backgroundColor: T.primary,
            borderRadius: 12,
          }}
        >
          <Feather name="download" size={18} color={T.primaryFg} />
          <Text style={{ color: T.primaryFg, fontWeight: '700', fontSize: 14 }}>{t('stats.exportExcel')}</Text>
        </Pressable>
        {/* Summary cards */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
          <View style={{ flex: 1, minWidth: 120, backgroundColor: T.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: T.border }}>
            <Text style={{ fontSize: 12, color: T.mutedFg, fontWeight: '700', letterSpacing: 0.5 }}>{t('stats.totalTasks')}</Text>
            <Text style={{ fontSize: 28, color: T.foreground, fontWeight: '800', marginTop: 4 }}>{total}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 120, backgroundColor: T.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: T.border }}>
            <Text style={{ fontSize: 12, color: T.mutedFg, fontWeight: '700', letterSpacing: 0.5 }}>{t('stats.completed')}</Text>
            <Text style={{ fontSize: 28, color: T.status.approvedFg, fontWeight: '800', marginTop: 4 }}>{completedCount}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 120, backgroundColor: T.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: T.border }}>
            <Text style={{ fontSize: 12, color: T.mutedFg, fontWeight: '700', letterSpacing: 0.5 }}>{t('stats.overdue')}</Text>
            <Text style={{ fontSize: 28, color: overdueCount > 0 ? T.status.rejectedFg : T.foreground, fontWeight: '800', marginTop: 4 }}>{overdueCount}</Text>
          </View>
        </View>

        {/* Charts: on wide screens two columns, else stacked */}
        <View style={isWide ? { flexDirection: 'row', flexWrap: 'wrap', gap: 16 } : undefined}>
          <View style={chartSectionStyle}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: T.primary, letterSpacing: 0.6, marginBottom: 14 }}>
              {t('stats.byStatus')}
            </Text>
            {STATUS_ORDER.map((status) => (
              <BarRow
                key={status}
                label={t(`task.status.${status}`)}
                count={byStatus[status]}
                total={total}
                color={statusStyle(status).bg}
              />
            ))}
          </View>

          <View style={chartSectionStyle}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: T.primary, letterSpacing: 0.6, marginBottom: 14 }}>
              {t('stats.byProject')}
            </Text>
            {projectEntries.length === 0 ? (
              <Text style={{ fontSize: 14, color: T.mutedFg }}>{t('stats.noData')}</Text>
            ) : (
              projectEntries.map(([name, count]) => (
                <BarRow key={name} label={name} count={count} total={total} color={T.primary} />
              ))
            )}
          </View>
        </View>

        <View style={{ backgroundColor: T.card, borderRadius: 12, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: T.border }}>
          <Text style={{ fontSize: 14, fontWeight: '700', color: T.primary, letterSpacing: 0.6, marginBottom: 14 }}>
            {t('stats.byCategory')}
          </Text>
          {categoryEntries.length === 0 ? (
            <Text style={{ fontSize: 14, color: T.mutedFg }}>{t('stats.noData')}</Text>
          ) : (
            categoryEntries.map(([name, count]) => (
              <BarRow key={name} label={name} count={count} total={total} color={T.primary} />
            ))
          )}
        </View>
      </ScrollView>
    </View>
  );
}
