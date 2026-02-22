-- Permite que usuarios con rol admin vean todos los perfiles y roles.
-- Sin esto, RLS suele dejar ver solo el propio perfil (por eso solo veías al admin).

-- 1) profiles: admin puede SELECT todas las filas
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_read_all_profiles" ON public.profiles;
CREATE POLICY "admin_read_all_profiles"
  ON public.profiles
  FOR SELECT
  USING (
    (SELECT public.has_perm_role('admin')) = true
  );

-- 2) user_permission_roles: admin puede SELECT todas las filas (para listar roles de cada usuario)
ALTER TABLE public.user_permission_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_read_all_user_permission_roles" ON public.user_permission_roles;
CREATE POLICY "admin_read_all_user_permission_roles"
  ON public.user_permission_roles
  FOR SELECT
  USING (
    (SELECT public.has_perm_role('admin')) = true
  );

-- Nota: si ya tienes políticas "users can read own profile" / "own user_permission_roles",
-- no las quites; con estas nuevas, el admin verá todos y el resto seguirá viendo solo lo suyo.
