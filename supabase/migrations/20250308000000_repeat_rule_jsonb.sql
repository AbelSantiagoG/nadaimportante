-- =============================================================================
-- Repetición avanzada: repeat_rule (intervalo, unidad, días de la semana, hasta).
-- repeat_rule: { "interval": 1, "unit": "week", "weekdays": [1, 3], "until": "2026-08-25" }
-- weekdays: 0 = Lunes, 1 = Martes, ... 6 = Domingo (ISO: Lun=1 no usado; usamos 0-6 para UI).
-- =============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'repeat_rule'
  ) THEN
    ALTER TABLE public.tasks ADD COLUMN repeat_rule jsonb;
  END IF;
END $$;
