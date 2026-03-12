-- =============================================================================
-- Repetición: crear la siguiente ocurrencia de una tarea recurrente (diaria/semanal/mensual).
-- Solo admin/manager. La tarea origen debe estar aprobada y tener repeat <> 'none'.
-- Asegura que la tabla tasks tenga columna "repeat" (normaliza desde "recurrence" si existe).
-- =============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'repeat') THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'recurrence') THEN
      ALTER TABLE public.tasks ADD COLUMN repeat text;
      UPDATE public.tasks SET repeat = COALESCE(recurrence, 'none');
      ALTER TABLE public.tasks DROP COLUMN recurrence;
    ELSE
      ALTER TABLE public.tasks ADD COLUMN repeat text DEFAULT 'none';
    END IF;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.create_next_recurrence(p_task_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.tasks%ROWTYPE;
  v_repeat text;
  v_next_due timestamptz;
  v_new_id uuid;
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF (SELECT public.has_perm_role('admin')) <> true AND (SELECT public.has_perm_role('manager')) <> true THEN
    RAISE EXCEPTION 'Only admin or manager can create next recurrence';
  END IF;

  SELECT * INTO v_row FROM public.tasks WHERE id = p_task_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task not found';
  END IF;
  v_repeat := COALESCE(v_row.repeat, 'none');
  IF v_repeat = 'none' THEN
    RAISE EXCEPTION 'Task is not recurring';
  END IF;

  v_next_due := (v_row.due_at::date + CASE v_repeat
    WHEN 'daily' THEN 1
    WHEN 'weekly' THEN 7
    WHEN 'monthly' THEN 0
    ELSE 1
  END * INTERVAL '1 day')::timestamptz;
  IF v_repeat = 'monthly' THEN
    v_next_due := (v_row.due_at::date + INTERVAL '1 month')::timestamptz;
  END IF;

  INSERT INTO public.tasks (
    title, description, status, due_at, planned_minutes,
    category_id, department_id, assigned_to_user_id, created_by, repeat
  ) VALUES (
    v_row.title, v_row.description, 'pending', v_next_due, v_row.planned_minutes,
    v_row.category_id, v_row.department_id, v_row.assigned_to_user_id, v_uid,
    v_repeat
  )
  RETURNING id INTO v_new_id;

  RETURN v_new_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_next_recurrence(uuid) TO authenticated;
