-- Flujo "Empezar de nuevo" (retry): cuando un worker reintenta una tarea rechazada,
-- la app hace UPDATE tasks SET status = 'in_progress' y debe dejar la fila consistente:
-- - status = 'in_progress'  =>  started_at debe estar definido (ya lo está del primer take)
-- - status = 'in_progress'  =>  completed_at y rejection_reason deben quedar NULL para
--   que la fila represente "en curso" de nuevo.
--
-- Si existe la restricción tasks_flow_consistency y falla al hacer retry, puede ser porque
-- exige que en_progress tenga completed_at NULL. Esta migración elimina la restricción
-- antigua (si existe) y define una que permita explícitamente el retry.
--
-- La app debe enviar en "take" / "retry" un update completo para estado in_progress:
--   status = 'in_progress', started_at = now(), completed_at = null, rejection_reason = null

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tasks_flow_consistency'
    AND conrelid = 'public.tasks'::regclass
  ) THEN
    ALTER TABLE public.tasks DROP CONSTRAINT tasks_flow_consistency;
  END IF;
END $$;

-- Nueva restricción que permite el flujo:
--   pending -> in_progress (take) -> completed/rejected -> in_progress (retry)
-- Para "Empezar de nuevo" la app debe enviar: status, started_at, completed_at = null, rejection_reason = null.
DO $$
BEGIN
  ALTER TABLE public.tasks
  ADD CONSTRAINT tasks_flow_consistency CHECK (
    (status = 'pending' AND started_at IS NULL AND completed_at IS NULL)
    OR (status = 'in_progress' AND started_at IS NOT NULL AND completed_at IS NULL)
    OR (status IN ('completed', 'approved') AND started_at IS NOT NULL AND completed_at IS NOT NULL)
    OR (status = 'rejected' AND started_at IS NOT NULL AND completed_at IS NOT NULL)
  );
EXCEPTION
  WHEN duplicate_object THEN NULL; -- ya existe
END $$;
