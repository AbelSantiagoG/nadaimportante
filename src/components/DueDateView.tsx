import { useContentLayout } from '@/src/hooks/useContentLayout';
import { T } from '@/src/theme/tokens';
import { isTaskVisibleInDateRange, isTaskVisibleOnDate } from '@/src/utils/taskHelpers';
import { Feather } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { TaskItem, type UiTask } from './TaskItem';

type SectionKey = 'overdue' | 'today' | 'week' | 'completed';
type Section = { key: SectionKey; title: string; data: UiTask[] };

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function endOfToday() {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d;
}

// helper: parse date safely
function safeDate(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function DueDateView({
  tasks,
  onTaskSelect,
  canToggleCompleted = true,
}: {
  tasks: UiTask[];
  onTaskSelect: (t: UiTask) => void;
  canToggleCompleted?: boolean;
}) {
  const { t } = useTranslation();
  const { isWide, maxContentWidth } = useContentLayout();
  const [search, setSearch] = useState('');
  const [showCompleted, setShowCompleted] = useState(false);

  const sections = useMemo<Section[]>(() => {
    const q = search.trim().toLowerCase();

    let base = showCompleted ? tasks : tasks.filter((x) => x.statusKey !== 'completed');

    if (q) {
      base = base.filter((task) => task.title.toLowerCase().includes(q));
    }

    const sToday = startOfToday();
    const eToday = endOfToday();
    const weekLimit = new Date(sToday);
    weekLimit.setDate(weekLimit.getDate() + 7);

    const overdue = base.filter((x) => {
      if (x.statusKey === 'completed') return false;
      if (x.repeatRule) {
        const start = safeDate(x.dueDate);
        if (!start || start >= sToday) return false;
        const yesterday = new Date(sToday);
        yesterday.setDate(yesterday.getDate() - 1);
        return isTaskVisibleInDateRange(x, start, yesterday);
      }
      const d = safeDate(x.dueDate);
      if (!d) return false;
      return d < sToday;
    });

    const today = base.filter((x) => {
      if (x.statusKey === 'completed') return false;
      return isTaskVisibleOnDate(x, sToday);
    });

    const week = base.filter((x) => {
      if (x.statusKey === 'completed') return false;
      const tomorrow = new Date(sToday);
      tomorrow.setDate(tomorrow.getDate() + 1);
      return isTaskVisibleInDateRange(x, tomorrow, weekLimit);
    });

    const done = showCompleted ? tasks.filter((x) => x.statusKey === 'completed') : [];

    const sortByDueAsc = (a: UiTask, b: UiTask) => {
      const da = safeDate(a.dueDate)?.getTime() ?? 0;
      const db = safeDate(b.dueDate)?.getTime() ?? 0;
      return da - db;
    };

    overdue.sort(sortByDueAsc);
    today.sort(sortByDueAsc);
    week.sort(sortByDueAsc);

    done.sort((a, b) => {
      const da = safeDate(a.dueDate)?.getTime() ?? 0;
      const db = safeDate(b.dueDate)?.getTime() ?? 0;
      return db - da;
    });

    const out: Section[] = [
      { key: 'overdue', title: t('due.overdue'), data: overdue },
      { key: 'today', title: t('due.today'), data: today },
      { key: 'week', title: t('due.week'), data: week },
    ];

    if (showCompleted) out.push({ key: 'completed', title: t('due.completed'), data: done });

    return out;
  }, [tasks, search, showCompleted, t]);

  const SectionHeader = ({ title, count }: { title: string; count: number }) => (
    <View
      style={{
        paddingHorizontal: 16,
        paddingTop: 14,
        paddingBottom: 10,
        backgroundColor: T.card,
        borderBottomWidth: 1,
        borderBottomColor: T.border,
      }}
    >
      <Text style={{ fontSize: 14, fontWeight: '800', letterSpacing: 1.2, color: T.mutedFg }}>
        {title.toUpperCase()} {count ? `(${count})` : ''}
      </Text>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: T.background, alignItems: isWide ? 'center' : 'stretch' }}>
      <View style={[{ flex: 1, backgroundColor: T.background, width: '100%' }, maxContentWidth != null && { maxWidth: maxContentWidth }]}>
      {/* Search + Toggle */}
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

        {canToggleCompleted && (
          <Pressable onPress={() => setShowCompleted((v) => !v)} style={{ marginTop: 10, alignSelf: 'flex-start' }}>
            <Text style={{ color: T.primary, fontWeight: '800' }}>
              {showCompleted ? t('due.hideCompleted') : t('due.showCompleted')}
            </Text>
          </Pressable>
        )}
      </View>

      {/* Sections */}
      <FlatList
        data={sections}
        keyExtractor={(s) => s.key}
        renderItem={({ item: section }) => {
          if (section.data.length === 0) return null;

          return (
            <View style={{ marginBottom: 10 }}>
              <SectionHeader title={section.title} count={section.data.length} />
              <View style={{ backgroundColor: T.card }}>
                {section.data.map((task) => (
                  <TaskItem key={task.id} task={task} onPress={() => onTaskSelect(task)} />
                ))}
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={{ height: 160, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: T.mutedFg }}>{t('task.empty')}</Text>
          </View>
        }
      />
      </View>
    </View>
  );
}
