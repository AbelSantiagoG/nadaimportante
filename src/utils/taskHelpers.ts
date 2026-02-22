import type { TaskStatus, UiTask } from '@/src/components/TaskItem';

/**
 * Obtiene el label traducido para un estado de tarea
 */
export function getTaskStatusLabel(status: TaskStatus, t: (key: string) => string): string {
  return t(`task.status.${status}`);
}

/**
 * Determina si una tarea está vencida (overdue)
 */
export function isTaskOverdue(task: UiTask): boolean {
  if (!task.dueDate) return false;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const due = new Date(task.dueDate);
  due.setHours(0, 0, 0, 0);
  return due < now;
}

/**
 * Determina si una tarea debe mostrar badge "overdue" o "was_late"
 * - Overdue: due_at < now AND status in (pending, in_progress, rejected)
 * - Was late: status in (completed, approved) AND was_late=true
 */
export function shouldShowOverdueBadge(task: UiTask, wasLate?: boolean | null): boolean {
  if (!task.dueDate) return false;
  
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const due = new Date(task.dueDate);
  due.setHours(0, 0, 0, 0);
  const isPastDue = due < now;
  
  // Para estados activos: mostrar si está vencida
  if (['pending', 'in_progress', 'rejected'].includes(task.statusKey)) {
    return isPastDue;
  }
  
  // Para estados finales: mostrar si was_late es true
  if (['completed', 'approved'].includes(task.statusKey)) {
    return wasLate === true;
  }
  
  return false;
}

/**
 * Determina qué acción primaria puede realizar un usuario en una tarea
 * Retorna null si no hay acción disponible
 */
export function getTaskPrimaryAction(
  task: UiTask | null,
  isWorker: boolean,
  isAdmin: boolean,
  isManager: boolean
): 'take' | 'complete' | 'approve' | 'reject' | 'retry' | 'close' | null {
  if (!task) return null;
  
  const canReview = isAdmin || isManager;
  
  // Worker actions
  if (isWorker) {
    if (task.statusKey === 'pending') return 'take';
    if (task.statusKey === 'in_progress') return 'complete';
    if (task.statusKey === 'rejected') return 'retry';
    return 'close';
  }
  
  // Admin/Manager actions
  if (canReview) {
    if (task.statusKey === 'completed') return 'approve'; // Puede aprobar o rechazar, pero retornamos 'approve' como acción principal
    return 'close';
  }
  
  return 'close';
}

/**
 * Determina si un worker puede tomar una tarea
 */
export function canWorkerTakeTask(task: UiTask | null): boolean {
  return task?.statusKey === 'pending';
}

/**
 * Determina si un worker puede completar una tarea
 */
export function canWorkerCompleteTask(task: UiTask | null): boolean {
  return task?.statusKey === 'in_progress';
}

/**
 * Determina si un admin/manager puede revisar una tarea
 */
export function canReviewTask(task: UiTask | null): boolean {
  return task?.statusKey === 'completed';
}
