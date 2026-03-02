import { CreateTaskSheet } from '@/src/components/CreateTaskSheet';
import { TaskDetailSheet } from '@/src/components/TaskDetailSheet';
import type { TaskStatus, UiTask } from '@/src/components/TaskItem';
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
  const { isAdmin, isManager, isWorker } = useMyRole();
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<UiTask[]>([]);
  const [selected, setSelected] = useState<UiTask | null>(null);
  const [open, setOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<UiTask | null>(null);

  const takeTask = useCallback(async (taskId: string) => {
    const { error } = await supabase.rpc('take_task', { p_task_id: taskId });
    if (error) {
      Alert.alert('', error.message || 'Error al tomar la tarea');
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
      Alert.alert('', error.message || 'Error al completar la tarea');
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
      Alert.alert('', error.message || 'Error al aprobar la tarea');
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
      Alert.alert('', error.message || 'Error al rechazar la tarea');
      console.log('reject error', error);
    }
    return error;
  }, []);

  const load = useCallback(async (): Promise<UiTask[]> => {
    setLoading(true);

    const { data, error } = await supabase
      .from('tasks')
      .select('id,title,status,due_at,planned_minutes,actual_minutes,was_late,rejection_reason,started_at,completed_at,description,assigned_to_user_id,repeat,categories(name),departments(name)')
      .order('due_at', { ascending: true })
      .limit(200);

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

    const mapped: UiTask[] = rows.map((x) => ({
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
      actualMinutes: x.actual_minutes ?? null,
      wasLate: x.was_late ?? null,
      rejectionReason: x.rejection_reason ?? null,
      startedAt: x.started_at ?? null,
      completedAt: x.completed_at ?? null,
    }));

    setTasks(mapped);
    setLoading(false);
    return mapped;
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  if (loading) {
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
          const list = await load();
          const updated = editingTask ? list.find((t) => t.id === editingTask.id) ?? null : null;
          setSelected(updated);
        }}
      />
    </>
  );
}
