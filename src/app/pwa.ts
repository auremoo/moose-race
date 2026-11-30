/**
 * Application installable (PWA) : service worker en production seulement.
 * Le cache est lié au build : une nouvelle version publiée remplace l'ancienne.
 */
export function registerServiceWorker(onUpdate: () => void): void {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  window.addEventListener('load', () => {
    // Première visite : pas de bandeau, il n'y a pas d'ancienne version à remplacer.
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker
      .register(`./sw.js?v=${__BUILD_ID__}`)
      .then((reg) => {
        reg.addEventListener('updatefound', () => {
          const w = reg.installing;
          w?.addEventListener('statechange', () => {
            if (w.state === 'activated' && hadController) onUpdate();
          });
        });
      })
      .catch(() => undefined);
  });
}
