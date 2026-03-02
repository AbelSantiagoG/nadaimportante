-- =============================================================================
-- Migración: Corrige permisos tras migrar a un nuevo proyecto Supabase
-- =============================================================================
-- Ejecuta este SQL en el SQL Editor del dashboard de tu proyecto.
-- Resuelve: "permission denied for table tasks", Edge Functions non-2xx.
-- =============================================================================

-- 1) Función has_perm_role (si no existe)
CREATE OR REPLACE FUNCTION public.has_perm_role(role_key text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_permission_roles upr
    JOIN public.permission_roles pr ON pr.id = upr.role_id
    WHERE upr.user_id = auth.uid()
      AND pr.key = role_key
      AND (pr.is_active IS NULL OR pr.is_active = true)
  );
$$;

CREATE TABLE IF NOT EXISTS public.permission_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_permission_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.permission_roles(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  UNIQUE(user_id, role_id)
);

-- Insertar roles si no existen (soporta esquema con columna name NOT NULL)
INSERT INTO public.permission_roles (key, name, is_active)
VALUES
  ('admin', 'Admin', true),
  ('manager', 'Manager', true),
  ('worker', 'Worker', true)
ON CONFLICT (key) DO UPDATE
  SET
    is_active = EXCLUDED.is_active,
    name = COALESCE(public.permission_roles.name, EXCLUDED.name);

-- 3) Tabla profiles (Supabase la crea con auth, pero asegurar columna is_active)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'is_active') THEN
    ALTER TABLE public.profiles ADD COLUMN is_active boolean DEFAULT true;
  END IF;
END $$;

-- 4) Tabla departments (la app usa departments, no projects; compatibilidad)
CREATE TABLE IF NOT EXISTS public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  key text,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'categories' AND column_name = 'is_active') THEN
    ALTER TABLE public.categories ADD COLUMN is_active boolean DEFAULT true;
  END IF;
END $$;

-- 5) Columna department_id en tasks (si la app usa departments)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'department_id') THEN
    ALTER TABLE public.tasks ADD COLUMN department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 6) RLS en tasks — CRÍTICO: sin esto aparece "permission denied for table tasks"
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_select_tasks" ON public.tasks;
CREATE POLICY "authenticated_select_tasks"
  ON public.tasks
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "admin_manager_insert_tasks" ON public.tasks;
CREATE POLICY "admin_manager_insert_tasks"
  ON public.tasks
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.has_perm_role('admin')) = true
    OR (SELECT public.has_perm_role('manager')) = true
  );

DROP POLICY IF EXISTS "admin_manager_update_tasks" ON public.tasks;
CREATE POLICY "admin_manager_update_tasks"
  ON public.tasks
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT public.has_perm_role('admin')) = true
    OR (SELECT public.has_perm_role('manager')) = true
  );

-- 7) RLS en departments (lectura para autenticados, insert para admin/manager)
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_read_departments" ON public.departments;
CREATE POLICY "authenticated_read_departments" ON public.departments FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "admin_manager_insert_departments" ON public.departments;
CREATE POLICY "admin_manager_insert_departments" ON public.departments FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_perm_role('admin')) = true OR (SELECT public.has_perm_role('manager')) = true);

-- 8) Dar permiso EXECUTE a la función para roles anon/authenticated
GRANT EXECUTE ON FUNCTION public.has_perm_role(text) TO anon;
GRANT EXECUTE ON FUNCTION public.has_perm_role(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_perm_role(text) TO service_role;

-- =============================================================================
-- IMPORTANTE: Asignar rol admin a tu usuario
-- =============================================================================
-- Sustituye YOUR_USER_UUID por el UUID de tu usuario (auth.users.id).
-- Para obtenerlo: Auth > Users en el dashboard, o ejecuta:
--   SELECT id, email FROM auth.users;
--
-- INSERT INTO public.user_permission_roles (user_id, role_id)
-- SELECT 'YOUR_USER_UUID'::uuid, id FROM public.permission_roles WHERE key = 'admin'
-- ON CONFLICT (user_id, role_id) DO NOTHING;
-- =============================================================================
