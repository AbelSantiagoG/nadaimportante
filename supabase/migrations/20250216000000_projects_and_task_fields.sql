-- Tabla de categorías (por si no existe; admin/manager pueden crear las suyas)
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_at timestamptz DEFAULT now()
);

-- Tabla de proyectos (admin/manager pueden crear los suyos)
CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_at timestamptz DEFAULT now()
);

-- Columnas opcionales en tasks (si no existen)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'description') THEN
    ALTER TABLE public.tasks ADD COLUMN description text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'project_id') THEN
    ALTER TABLE public.tasks ADD COLUMN project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'checklist') THEN
    ALTER TABLE public.tasks ADD COLUMN checklist jsonb DEFAULT '[]'::jsonb;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'recurrence') THEN
    ALTER TABLE public.tasks ADD COLUMN recurrence text DEFAULT 'none';
  END IF;
END $$;

-- RLS: solo autenticados pueden leer proyectos (admin/manager pueden insertar; puedes restringir con políticas)
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "authenticated_read_projects" ON public.projects;
CREATE POLICY "authenticated_read_projects" ON public.projects FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "admin_manager_insert_projects" ON public.projects;
CREATE POLICY "admin_manager_insert_projects" ON public.projects FOR INSERT WITH CHECK ((SELECT public.has_perm_role('admin')) = true OR (SELECT public.has_perm_role('manager')) = true);

-- Permitir a admin/manager insertar categorías si la tabla existe
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'categories') THEN
    ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "authenticated_read_categories" ON public.categories;
    CREATE POLICY "authenticated_read_categories" ON public.categories FOR SELECT TO authenticated USING (true);
    DROP POLICY IF EXISTS "admin_manager_insert_categories" ON public.categories;
    CREATE POLICY "admin_manager_insert_categories" ON public.categories FOR INSERT WITH CHECK ((SELECT public.has_perm_role('admin')) = true OR (SELECT public.has_perm_role('manager')) = true);
  END IF;
END $$;
