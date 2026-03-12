-- =============================================================================
-- task_evidence: RLS para que workers puedan subir evidencia de sus tareas
-- Storage: políticas para el bucket task-evidence (upload y lectura)
-- =============================================================================

-- 1) Tabla task_evidence (por si no existe)
CREATE TABLE IF NOT EXISTS public.task_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  note text,
  created_at timestamptz DEFAULT now()
);

-- 2) RLS en task_evidence
ALTER TABLE public.task_evidence ENABLE ROW LEVEL SECURITY;

-- SELECT: cualquier autenticado puede leer (la app filtra por tarea)
DROP POLICY IF EXISTS "authenticated_select_task_evidence" ON public.task_evidence;
CREATE POLICY "authenticated_select_task_evidence"
  ON public.task_evidence
  FOR SELECT
  TO authenticated
  USING (true);

-- INSERT: admin/manager siempre; worker solo si la tarea está asignada a él
DROP POLICY IF EXISTS "task_evidence_insert_policy" ON public.task_evidence;
CREATE POLICY "task_evidence_insert_policy"
  ON public.task_evidence
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (uploaded_by = auth.uid())
    AND (
      (SELECT public.has_perm_role('admin')) = true
      OR (SELECT public.has_perm_role('manager')) = true
      OR EXISTS (
        SELECT 1 FROM public.tasks t
        WHERE t.id = task_id
          AND t.assigned_to_user_id = auth.uid()
      )
    )
  );

-- 3) Función add_task_evidence (SECURITY DEFINER para uso desde la app; repite la lógica de permiso)
-- Eliminar la versión existente para poder cambiar el tipo de retorno si difiere
DROP FUNCTION IF EXISTS public.add_task_evidence(uuid, text, text);

CREATE OR REPLACE FUNCTION public.add_task_evidence(
  p_task_id uuid,
  p_file_path text,
  p_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  -- Solo admin, manager, o worker asignado a la tarea
  IF (SELECT public.has_perm_role('admin')) = true
     OR (SELECT public.has_perm_role('manager')) = true
     OR EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = p_task_id AND t.assigned_to_user_id = v_uid) THEN
    INSERT INTO public.task_evidence (task_id, file_path, uploaded_by, note)
    VALUES (p_task_id, p_file_path, v_uid, p_note);
  ELSE
    RAISE EXCEPTION 'Not allowed to add evidence for this task';
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.add_task_evidence(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_task_evidence(uuid, text, text) TO service_role;

-- 4) Storage: bucket task-evidence — permitir a autenticados subir y leer
-- (El bucket debe existir; crearlo desde el dashboard si no existe: Storage > New bucket > task-evidence)

-- Política INSERT: usuarios autenticados pueden subir a task-evidence
DROP POLICY IF EXISTS "task_evidence_storage_insert" ON storage.objects;
CREATE POLICY "task_evidence_storage_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'task-evidence');

-- Política SELECT: usuarios autenticados pueden leer (para signed URLs / thumbnails)
DROP POLICY IF EXISTS "task_evidence_storage_select" ON storage.objects;
CREATE POLICY "task_evidence_storage_select"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'task-evidence');
