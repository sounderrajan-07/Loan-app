/* Preload the two most important self-hosted font files through the
   build tool's hashed asset URLs so the browser fetches them in parallel
   with the app bundle instead of waiting for CSS parsing. */
import interLatinUrl from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url';
import notoTamilUrl from '@fontsource-variable/noto-sans-tamil/files/noto-sans-tamil-tamil-wght-normal.woff2?url';

export function preloadAppFonts() {
  if (typeof document === 'undefined') return;
  for (const href of [interLatinUrl, notoTamilUrl]) {
    if (!href) continue;
    if (document.querySelector(`link[rel="preload"][href="${href}"]`)) continue;
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'font';
    link.type = 'font/woff2';
    link.crossOrigin = 'anonymous';
    link.href = href;
    document.head.appendChild(link);
  }
}
