-- Asegura que: (1) admin vea todos, (2) cada usuario vea su propio perfil/roles, (3) permission_roles sea legible para el JOIN.

-- profiles: usuario puede leer su propia fila (si no existe esta política, solo admin vería algo)
DROP POLICY IF EXISTS "users_read_own_profile" ON public.profiles;
CREATE POLICY "users_read_own_profile"
  ON public.profiles
  FOR SELECT
  USING (auth.uid() = id);

-- user_permission_roles: usuario puede leer sus propios roles
DROP POLICY IF EXISTS "users_read_own_user_permission_roles" ON public.user_permission_roles;
CREATE POLICY "users_read_own_user_permission_roles"
  ON public.user_permission_roles
  FOR SELECT
  USING (auth.uid() = user_id);

-- permission_roles: tabla de lookup (admin, manager, worker); cualquier autenticado puede leer para el JOIN
ALTER TABLE public.permission_roles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "authenticated_read_permission_roles" ON public.permission_roles;
CREATE POLICY "authenticated_read_permission_roles"
  ON public.permission_roles
  FOR SELECT
  TO authenticated
  USING (true);
