/**
 * Nombre del bucket de Supabase Storage para evidencias de tareas.
 * Si en tu proyecto el bucket tiene otro nombre (p. ej. tras migrar la BD),
 * cámbialo aquí o define EXPO_PUBLIC_STORAGE_EVIDENCE_BUCKET en .env
 */
export const EVIDENCE_BUCKET =
  (typeof process !== 'undefined' && process.env.EXPO_PUBLIC_STORAGE_EVIDENCE_BUCKET) ||
  'task-evidence';
