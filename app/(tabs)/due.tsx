import { DueDateView } from '@/src/components/DueDateView';
import { TaskDetailSheet } from '@/src/components/TaskDetailSheet';
import type { TaskStatus, UiTask } from '@/src/components/TaskItem';
import { useMyRole } from '@/src/hooks/useMyRole';
import { supabase } from '@/src/lib/supabase';
import { T } from '@/src/theme/tokens';
import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, View } from 'react-native';

function plannedHoursFromMinutes(minutes?: number | null) {
  if (!minutes || minutes <= 0) return 0;
  return Math.round((minutes / 60) * 2) / 2;
}

export default function DueScreen() {
  const { t } = useTranslation();
  const role = useMyRole();

  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<UiTask[]>([]);
  const [selected, setSelected] = useState<UiTask | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async (): Promise<UiTask[]> => {
    if (role.loading) {
      setLoading(false);
      return [];
    }

    setLoading(true);

    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id ?? null;

    let q = supabase
      .from('tasks')
      .select('id,title,status,due_at,planned_minutes,actual_minutes,was_late,rejection_reason,started_at,completed_at,description,assigned_to_user_id,repeat,categories(name),departments(name)')
      .order('due_at', { ascending: true })
      .limit(200);

    // ✅ Worker: SOLO asignadas a él + SOLO pendientes
    const pendingWorker: TaskStatus[] = ['pending', 'in_progress', 'rejected'];

    if (role.isWorker && userId) {
      q = q.eq('assigned_to_user_id', userId).in('status', pendingWorker);
    } else {
      // Admin/Manager (o sin rol): en Due por defecto NO traemos completadas ni aprobadas
      q = q.not('status', 'eq', 'completed').not('status', 'eq', 'approved');
    }

    const { data, error } = await q;

    if (error) {
      setLoading(false);
      console.log('load tasks error', error);
      setTasks([]);
      return [];
    }

    const rows = (data ?? []) as any[];
    const assigneeIds = [...new Set(rows.map((x) => x.assigned_to_user_id).filter(Boolean))] as string[];
    const profileMap: Record<string, string> = {};
    if (assigneeIds.length > 0) {
      const { data: profiles } = await supabase.from('profiles').select('id, full_name').in('id', assigneeIds);
      (profiles ?? []).forEach((p: { id: string; full_name: string | null }) => {
        profileMap[p.id] = p.full_name ?? '—';
      });
    }

    const mapped: UiTask[] = rows.map((x: any) => {
      const cat = x.categories;
      const categoryName = Array.isArray(cat) ? (cat[0]?.name ?? '—') : (cat?.name ?? '—');
      const dept = x.departments;
      const departmentName = Array.isArray(dept) ? (dept[0]?.name ?? null) : (dept?.name ?? null);
      const safeDue = x.due_at ?? new Date().toISOString();

      return {
        id: x.id,
        title: x.title,
        category: categoryName,
        project: departmentName,
        plannedHours: plannedHoursFromMinutes(x.planned_minutes),
        statusKey: x.status,
        dueDate: safeDue,
        assigneeName: x.assigned_to_user_id ? profileMap[x.assigned_to_user_id] ?? '—' : '—',
        description: x.description ?? null,
        repeat: x.repeat ?? null,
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
  }, [t, role.loading, role.isWorker]);

  useEffect(() => {
    load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const takeTask = async (taskId: string) => {
    const { error } = await supabase.rpc('take_task', { p_task_id: taskId });
    if (error) {
      Alert.alert('', error.message || 'Error al tomar la tarea');
      console.log('take error', error);
    }
    return error;
  };

  const completeTask = async (taskId: string, actualMinutes?: number) => {
    const { error } = await supabase.rpc('complete_task_worker', {
      p_task_id: taskId,
      p_actual_minutes: actualMinutes !== undefined ? actualMinutes : null,
    });
    if (error) {
      Alert.alert('', error.message || 'Error al completar la tarea');
      console.log('complete error', error);
    }
    return error;
  };

  const approveTask = async (taskId: string) => {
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
  };

  const rejectTask = async (taskId: string, reason: string) => {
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
  };

  if (loading || role.loading) {
    return (
      <View style={{ flex: 1, backgroundColor: T.background, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <>
      <DueDateView
        tasks={tasks}
        canToggleCompleted={!role.isWorker} // ✅ worker NO ve toggle
        onTaskSelect={(task) => {
          setSelected(task);
          setOpen(true);
        }}
      />

      <TaskDetailSheet
        visible={open}
        task={selected}
        onClose={() => setOpen(false)}
        mode="readonly"
        onTake={async (task) => {
          const err = await takeTask(task.id);
          if (!err) {
            await load();
            setOpen(false);
          }
        }}
        onComplete={async (task, actualMinutes) => {
          const err = await completeTask(task.id, actualMinutes);
          if (!err) {
            const list = await load();
            const updated = list.find((t) => t.id === task.id) ?? null;
            setSelected(updated);
            if (!role.isWorker) setOpen(false);
          }
        }}
        onApprove={async (task) => {
          const err = await approveTask(task.id);
          if (!err) {
            await load();
            setOpen(false);
          }
        }}
        onReject={async (task, reason) => {
          const err = await rejectTask(task.id, reason);
          if (!err) {
            await load();
            setOpen(false);
          }
        }}
      />
    </>
  );
}
