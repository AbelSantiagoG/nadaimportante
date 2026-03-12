import { useWindowDimensions } from 'react-native';

/** Breakpoint a partir del cual centramos contenido con max-width (tablet) */
const TABLET_BREAKPOINT = 768;
/** Breakpoint para escritorio (más ancho de contenido) */
const DESKTOP_BREAKPOINT = 1024;

/** Ancho máximo del contenido en tablet (768–1023px) */
const TABLET_MAX_WIDTH = 800;
/** Ancho máximo en escritorio (≥1024px), p. ej. iPad Pro o monitor */
const DESKTOP_MAX_WIDTH = 960;

/**
 * Hook para layout responsive: en móvil usa todo el ancho;
 * en tablet/desktop centra el contenido con un max-width para que se vea bien.
 */
export function useContentLayout(): {
  width: number;
  maxContentWidth: number | undefined;
  isWide: boolean;
} {
  const { width } = useWindowDimensions();

  const isWide = width >= TABLET_BREAKPOINT;
  const maxContentWidth =
    width >= DESKTOP_BREAKPOINT
      ? DESKTOP_MAX_WIDTH
      : width >= TABLET_BREAKPOINT
        ? TABLET_MAX_WIDTH
        : undefined;

  return { width, maxContentWidth, isWide };
}
