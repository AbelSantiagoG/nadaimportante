-- =============================================================================
-- ASIGNAR ROL ADMIN A TU USUARIO
-- =============================================================================
-- Ejecuta esto en el SQL Editor de Supabase DESPUÉS de aplicar la migración
-- 20250222120000_fix_permissions_and_tasks_rls.sql
--
-- Sustituye 'tu-email@ejemplo.com' por tu email de login.
-- =============================================================================

INSERT INTO public.user_permission_roles (user_id, role_id)
SELECT u.id, pr.id
FROM auth.users u
CROSS JOIN public.permission_roles pr
WHERE u.email = 'tu-email@ejemplo.com'
  AND pr.key = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM public.user_permission_roles upr
    WHERE upr.user_id = u.id AND upr.role_id = pr.id
  );
