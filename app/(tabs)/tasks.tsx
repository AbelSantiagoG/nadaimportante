import { CreateTaskSheet } from '@/src/components/CreateTaskSheet';
import { TaskDetailSheet } from '@/src/components/TaskDetailSheet';
import type { RepeatRule, TaskStatus, UiTask } from '@/src/components/TaskItem';
import { TaskList } from '@/src/components/TaskList';
import { useMyRole } from '@/src/hooks/useMyRole';
import { supabase } from '@/src/lib/supabase';
import { T } from '@/src/theme/tokens';
import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, View } from 'react-native';

/** Supabase puede devolver la relación como objeto o como array */
type RelName = { name: string } | { name: string }[] | null;

type DbTaskRow = {
  id: string;
  title: string;
  status: TaskStatus;
  due_at: string;
  planned_minutes: number;
  actual_minutes: number | null;
  was_late: boolean | null;
  rejection_reason: string | null;
  started_at: string | null;
  completed_at: string | null;
  description: string | null;
  assigned_to_user_id: string | null;
  repeat: string | null;
  categories: RelName;
  departments: RelName;
};

function relName(r: RelName): string | null {
  if (!r) return null;
  return Array.isArray(r) ? (r[0]?.name ?? null) : r.name ?? null;
}

function plannedHoursFromMinutes(minutes: number) {
  if (!minutes || minutes <= 0) return 0;
  return Math.round((minutes / 60) * 2) / 2;
}

export default function TasksScreen() {
  const { t } = useTranslation();
  const { isAdmin, isManager, isWorker, loading: roleLoading } = useMyRole();
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<UiTask[]>([]);
  const [selected, setSelected] = useState<UiTask | null>(null);
  const [open, setOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<UiTask | null>(null);
  const [evidenceRefreshKey, setEvidenceRefreshKey] = useState(0);

  const takeTask = useCallback(async (taskId: string) => {
    const { error } = await supabase.rpc('take_task', { p_task_id: taskId });
    if (error) {
      Alert.alert('', error.message || t('task.takeError'));
      console.log('take error', error);
    }
    return error;
  }, []);

  const completeTask = useCallback(async (taskId: string, actualMinutes?: number) => {
    const { error } = await supabase.rpc('complete_task_worker', {
      p_task_id: taskId,
      p_actual_minutes: actualMinutes !== undefined ? actualMinutes : null,
    });
    if (error) {
      Alert.alert('', error.message || t('task.completeError'));
      console.log('complete error', error);
    }
    return error;
  }, []);

  const approveTask = useCallback(async (taskId: string) => {
    const { error } = await supabase.rpc('review_task', {
      p_task_id: taskId,
      p_decision: 'approved',
      p_note: null,
      p_rejection_reason: null,
    });
    if (error) {
      Alert.alert('', error.message || t('task.approveError'));
      console.log('approve error', error);
    }
    return error;
  }, []);

  const rejectTask = useCallback(async (taskId: string, reason: string) => {
    const { error } = await supabase.rpc('review_task', {
      p_task_id: taskId,
      p_decision: 'rejected',
      p_note: null,
      p_rejection_reason: reason,
    });
    if (error) {
      Alert.alert('', error.message || t('task.rejectError'));
      console.log('reject error', error);
    }
    return error;
  }, []);

  const load = useCallback(async (): Promise<UiTask[]> => {
    setLoading(true);

    const taskColumnsBase = 'id,title,status,due_at,planned_minutes,actual_minutes,was_late,rejection_reason,started_at,completed_at,description,assigned_to_user_id,repeat,categories(name),departments(name)';
    const taskColumnsWithRule = taskColumnsBase + ',repeat_rule';

    let query = supabase
      .from('tasks')
      .select(taskColumnsWithRule)
      .order('due_at', { ascending: true })
      .limit(200);

    if (isWorker) {
      const { data: { user } } = await supabase.auth.getUser();
      if (user?.id) query = query.eq('assigned_to_user_id', user.id);
    }

    let data: unknown = null;
    let error: { code?: string; message?: string } | null = null;
    const first = await query;
    data = first.data;
    error = first.error;

    if (error?.code === '42703') {
      let fallback = supabase.from('tasks').select(taskColumnsBase).order('due_at', { ascending: true }).limit(200);
      if (isWorker) {
        const { data: { user } } = await supabase.auth.getUser();
        if (user?.id) fallback = fallback.eq('assigned_to_user_id', user.id);
      }
      const res = await fallback;
      data = res.data;
      error = res.error;
    }

    if (error) {
      setLoading(false);
      console.log('load tasks error', error);
      setTasks([]);
      return [];
    }

    const rows = (data ?? []) as DbTaskRow[];
    const assigneeIds = [...new Set(rows.map((x) => x.assigned_to_user_id).filter(Boolean))] as string[];
    const profileMap: Record<string, string> = {};
    if (assigneeIds.length > 0) {
      const { data: profiles } = await supabase.from('profiles').select('id, full_name').in('id', assigneeIds);
      (profiles ?? []).forEach((p: { id: string; full_name: string | null }) => {
        profileMap[p.id] = p.full_name ?? '—';
      });
    }

    const mapped: UiTask[] = rows.map((x) => {
      const rawRule = (x as { repeat_rule?: unknown }).repeat_rule;
      let repeatRule: UiTask['repeatRule'] = null;
      if (rawRule && typeof rawRule === 'object' && !Array.isArray(rawRule)) {
        const r = rawRule as Record<string, unknown>;
        if (r.interval != null && r.unit) {
          repeatRule = {
            interval: Number(r.interval) || 1,
            unit: (r.unit as RepeatRule['unit']) || 'week',
            weekdays: Array.isArray(r.weekdays) ? r.weekdays.map(Number) : undefined,
            until: typeof r.until === 'string' ? r.until : null,
          };
        }
      }
      return {
        id: x.id,
        title: x.title,
        category: relName(x.categories) ?? '—',
        project: relName(x.departments),
        plannedHours: plannedHoursFromMinutes(x.planned_minutes),
        statusKey: x.status,
        dueDate: x.due_at ?? new Date().toISOString(),
        assigneeName: x.assigned_to_user_id ? profileMap[x.assigned_to_user_id] ?? '—' : '—',
        description: x.description ?? null,
        repeat: x.repeat ?? null,
        repeatRule: repeatRule ?? null,
        actualMinutes: x.actual_minutes ?? null,
        wasLate: x.was_late ?? null,
        rejectionReason: x.rejection_reason ?? null,
        startedAt: x.started_at ?? null,
        completedAt: x.completed_at ?? null,
      };
    });

    setTasks(mapped);
    setLoading(false);
    return mapped;
  }, [t, isWorker]);

  useEffect(() => {
    if (!roleLoading) load();
  }, [load, roleLoading]);

  useFocusEffect(
    useCallback(() => {
      if (!roleLoading) load();
    }, [load, roleLoading])
  );

  if (loading || roleLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: T.background, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <>
      <TaskList
        tasks={tasks}
        onTaskSelect={(task) => {
          setSelected(task);
          setOpen(true);
        }}
        onCreateTask={() => setCreateOpen(true)}
        showCreateButton={isAdmin || isManager}
        showAssigneeFilter={isAdmin}
      />

      <CreateTaskSheet
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => {
          setCreateOpen(false);
          load();
        }}
      />

      <TaskDetailSheet
        visible={open}
        task={selected}
        evidenceRefreshKey={evidenceRefreshKey}
        onClose={() => setOpen(false)}
        onTake={async (task) => {
          const err = await takeTask(task.id);
          if (!err) {
            load();
            setOpen(false);
          }
        }}
        onComplete={async (task, actualMinutes) => {
          const err = await completeTask(task.id, actualMinutes);
          if (!err) {
            const list = await load();
            const updated = list.find((t) => t.id === task.id) ?? null;
            setSelected(updated);
            if (!isWorker) setOpen(false);
          }
        }}
        onApprove={async (task) => {
          const err = await approveTask(task.id);
          if (!err) {
            load();
            setOpen(false);
          }
        }}
        onReject={async (task, reason) => {
          const err = await rejectTask(task.id, reason);
          if (!err) {
            load();
            setOpen(false);
          }
        }}
        onEdit={(task) => {
          setEditingTask(task);
          setEditOpen(true);
        }}
      />

      <CreateTaskSheet
        visible={editOpen}
        mode="edit"
        taskToEdit={editingTask}
        onClose={() => setEditOpen(false)}
        onCreated={async () => {
          setEditOpen(false);
          setEvidenceRefreshKey((k) => k + 1);
          const list = await load();
          const updated = editingTask ? list.find((t) => t.id === editingTask.id) ?? null : null;
          setSelected(updated);
        }}
      />
    </>
  );
}
