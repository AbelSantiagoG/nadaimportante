import type { TaskStatus, UiTask } from '@/src/components/TaskItem';

/** Lunes = 0, Martes = 1, ..., Domingo = 6 (para coincidir con la UI) */
function getWeekdayMonToSun(d: Date): number {
  const js = d.getDay(); // 0=Dom, 1=Lu, ..., 6=Sa
  return js === 0 ? 6 : js - 1;
}

/**
 * Indica si una tarea debe mostrarse en una fecha concreta según su repetición.
 * Sin repeatRule: solo se muestra si dueDate coincide con viewDate.
 * Con repeatRule: se muestra si viewDate está en [dueDate, until] y cumple intervalo y días.
 */
export function isTaskVisibleOnDate(task: UiTask, viewDate: Date): boolean {
  const view = new Date(viewDate);
  view.setHours(0, 0, 0, 0);
  const viewTime = view.getTime();

  const due = task.dueDate ? new Date(task.dueDate) : null;
  if (!due) return false;
  due.setHours(0, 0, 0, 0);
  const startTime = due.getTime();

  const rule = task.repeatRule;
  if (!rule || !rule.unit) {
    return viewTime === startTime;
  }

  if (viewTime < startTime) return false;
  const until = rule.until ? new Date(rule.until) : null;
  if (until) {
    until.setHours(23, 59, 59, 999);
    if (viewTime > until.getTime()) return false;
  }

  const interval = Math.max(1, rule.interval ?? 1);

  switch (rule.unit) {
    case 'day': {
      const daysDiff = Math.floor((viewTime - startTime) / (24 * 60 * 60 * 1000));
      return daysDiff % interval === 0;
    }
    case 'week': {
      const weekdays = rule.weekdays;
      const weekday = getWeekdayMonToSun(view);
      if (weekdays && weekdays.length > 0 && !weekdays.includes(weekday)) return false;
      const weeksDiff = Math.floor((viewTime - startTime) / (7 * 24 * 60 * 60 * 1000));
      return weeksDiff % interval === 0;
    }
    case 'month': {
      if (due.getDate() !== view.getDate()) return false;
      const monthsDiff = (view.getFullYear() - due.getFullYear()) * 12 + (view.getMonth() - due.getMonth());
      return monthsDiff >= 0 && monthsDiff % interval === 0;
    }
    case 'year': {
      if (due.getMonth() !== view.getMonth() || due.getDate() !== view.getDate()) return false;
      const yearsDiff = view.getFullYear() - due.getFullYear();
      return yearsDiff >= 0 && yearsDiff % interval === 0;
    }
    default:
      return viewTime === startTime;
  }
}

/** True si la tarea se muestra en algún día del rango [startInclusive, endInclusive]. */
export function isTaskVisibleInDateRange(
  task: UiTask,
  startInclusive: Date,
  endInclusive: Date
): boolean {
  const start = new Date(startInclusive);
  start.setHours(0, 0, 0, 0);
  const end = new Date(endInclusive);
  end.setHours(23, 59, 59, 999);
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    if (isTaskVisibleOnDate(task, d)) return true;
  }
  return false;
}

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
