import { expect, test, type Page } from '@playwright/test';

/** Ce que le jeu expose sur window pour les tests (sous-ensemble utilisé ici). */
interface PanacheWindow {
  panache: {
    race: {
      laps: number;
      track: { length: number };
      racers: { distance: number; moose: { speed: number } }[];
      hazards: { bears: unknown[] } | null;
    };
  };
}

/** Sauvegarde de départ : didacticiel déjà vu, pour aller droit au but. */
async function freshStart(page: Page, extra: Record<string, unknown> = {}) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Les erreurs écrites dans la console comptent aussi (Three.js y signale ses mauvais usages).
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/');
  await page.evaluate((e) => localStorage.setItem('panache.v1', JSON.stringify({ schema: 2, tutorialDone: true, ...e })), extra);
  await page.reload();
  return errors;
}

test("l'accueil s'affiche sans erreur", async ({ page }) => {
  const errors = await freshStart(page);
  await expect(page.locator('.logo')).toHaveText('Panache');
  await expect(page.locator('#btn-play')).toBeVisible();
  await expect(page.locator('#btn-daily')).toBeVisible();
  expect(errors).toEqual([]);
});

test('une course se lance, se met en pause et se termine avec des pièces', async ({ page }) => {
  const errors = await freshStart(page, { botCount: 3 });
  await page.click('#btn-play');
  await page.locator('.course-card').first().click();
  await page.click('#btn-go');
  await page.keyboard.down('ArrowUp');
  // Le rendu logiciel de la CI est lent : on attend que l'orignal ait pris de la vitesse.
  await page.waitForFunction(() => (window as unknown as PanacheWindow).panache.race.racers[0].moose.speed > 5, undefined, {
    timeout: 60_000,
  });
  await page.keyboard.press('Escape');
  await expect(page.locator('#pause-menu')).toBeVisible();
  await page.click('#btn-resume');
  await page.evaluate(() => {
    const r = (window as unknown as PanacheWindow).panache.race;
    r.racers[0].distance = r.laps * r.track.length - 2;
  });
  // Victoire ou podium : ralenti de l'arrivée, qu'un toucher fait passer.
  const replay = page.locator('#replay-banner');
  await replay.waitFor({ state: 'visible', timeout: 5_000 }).then(
    () => replay.click(),
    () => undefined,
  );
  await expect(page.locator('#results')).toBeVisible({ timeout: 10_000 });
  const coins = await page.evaluate(() => JSON.parse(localStorage.getItem('panache.v1')!).coins);
  expect(coins).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('Enclos et Comptoir fonctionnent', async ({ page }) => {
  const errors = await freshStart(page, { coins: 5000 });
  await page.click('.tile[data-feature="enclos"]');
  await expect(page.locator('#enclos-grid .moose-card')).toHaveCount(20);
  await page.locator('#enclos-grid .moose-card').first().click();
  await page.click('#detail-main');
  const lvl = await page.evaluate(() => JSON.parse(localStorage.getItem('panache.v1')!).levels.bucheron);
  expect(lvl).toBe(2);
  await page.click('#detail-close');
  await page.click('#screen-enclos [data-back]');
  await page.click('.tile[data-feature="comptoir"]');
  await page.click('#btn-loot');
  await expect(page.locator('#loot-reveal')).toBeVisible();
  expect(errors).toEqual([]);
});

test('la langue passe en anglais', async ({ page }) => {
  await freshStart(page);
  await page.click('#btn-settings');
  await page.click('.seg[data-lang="en"]');
  await page.click('#btn-settings-back');
  await expect(page.locator('#btn-play')).toHaveText('Play');
  // En anglais, le jeu s'appelle Moose Race (logo, onglet, installation).
  await expect(page.locator('.logo')).toHaveText('Moose Race');
  await expect(page).toHaveTitle('Moose Race');
  expect(await page.getAttribute('#manifest', 'href')).toContain('manifest-en');
});

test('le mode Ours et castors démarre avec des ours', async ({ page }) => {
  // 8e circuit (Boucle grise) : débloqué par un podium sur le 7e.
  const errors = await freshStart(page, { mode: 'special', difficulty: 'difficile', botCount: 5, podiumCourses: ['crepuscule-manitoba'] });
  await page.click('#btn-play');
  await page.locator('.course-card').nth(7).click();
  await page.click('#btn-go');
  await page.waitForTimeout(1000);
  const bears = await page.evaluate(() => (window as unknown as PanacheWindow).panache.race.hazards?.bears.length ?? 0);
  expect(bears).toBeGreaterThan(0);
  await expect(page.locator('#btn-castor')).toBeVisible();
  expect(errors).toEqual([]);
});

test("un coffre prêt s'ouvre depuis l'accueil", async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Les erreurs écrites dans la console comptent aussi (Three.js y signale ses mauvais usages).
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/');
  await page.evaluate(() =>
    localStorage.setItem('panache.v1', JSON.stringify({ schema: 4, tutorialDone: true, chestSeq: 1, chests: [{ id: 1, type: 'erable' }] })),
  );
  await page.reload();
  await page.locator('.chest-slot.is-ready').click({ force: true });
  await expect(page.locator('#chest-reveal')).toBeVisible();
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('panache.v1')!));
  expect(s.chests).toHaveLength(0);
  expect(s.coins).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('le didacticiel (1 tour) rapporte 20 pièces, sans record ni course comptée', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Les erreurs écrites dans la console comptent aussi (Three.js y signale ses mauvais usages).
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('panache.v1', JSON.stringify({ schema: 6 })));
  await page.reload();
  await page.click('.tile[data-feature="didacticiel"]', { force: true });
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction(() => (window as unknown as PanacheWindow).panache.race.racers[0].moose.speed > 5, undefined, {
    timeout: 60_000,
  });
  await page.evaluate(() => {
    const r = (window as unknown as PanacheWindow).panache.race;
    r.racers[0].distance = r.laps * r.track.length - 2;
  });
  await expect(page.locator('#results')).toBeVisible({ timeout: 10_000 });
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('panache.v1')!));
  expect(save.bestTimes).toEqual({});
  expect(save.bestLaps).toEqual({});
  expect(save.coins).toBe(20);
  expect(save.stats.races).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem('panache.ghost.prairie-tranquille'))).toBeNull();
  expect(errors).toEqual([]);
});

test('sur un petit téléphone, texte à 130 %, tout l’accueil tient sans défiler', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const errors = await freshStart(page, { uiScale: 1.3 });
  await expect(page.locator('#btn-play')).toBeVisible();
  const fit = await page.evaluate(() => {
    const home = document.getElementById('screen-home')!;
    const bottom = (sel: string) => document.querySelector(sel)!.getBoundingClientRect().bottom;
    return { overflow: home.scrollHeight - home.clientHeight, play: bottom('#btn-play'), tiles: bottom('.tile-grid'), h: innerHeight };
  });
  expect(fit.overflow).toBeLessThanOrEqual(1);
  expect(fit.play).toBeLessThanOrEqual(fit.h);
  expect(fit.tiles).toBeLessThanOrEqual(fit.h);
  expect(errors).toEqual([]);
});

test('hors ligne dès la fin de la première visite', async ({ page, context }) => {
  const errors = await freshStart(page);
  const failed: string[] = [];
  page.on('requestfailed', (r) => failed.push(`${r.url()} ${r.failure()?.errorText ?? ''}`));
  // Le service worker met tout le build en cache à l'installation. Chaque étape a son propre délai :
  // en cas d'échec, on sait laquelle a traîné.
  await test.step('service worker actif', () =>
    page.waitForFunction(() => navigator.serviceWorker.ready.then((r) => !!r.active), undefined, { timeout: 30_000 }));
  await context.setOffline(true);
  await test.step('rechargement hors ligne', () => page.reload({ timeout: 30_000, waitUntil: 'domcontentloaded' }));
  await expect(page.locator('.logo')).toHaveText('Panache');
  await expect(page.locator('#btn-play')).toBeVisible();
  // Le moteur du jeu a bien été chargé depuis le cache et a démarré.
  const started = await page
    .waitForFunction(() => 'panache' in window, undefined, { timeout: 40_000 })
    .then(() => true)
    .catch(() => false);
  if (!started) {
    const state = await page.evaluate(async () => ({
      controlled: !!navigator.serviceWorker.controller,
      caches: await caches.keys(),
      cached: await caches.keys().then(async (k) => (k[0] ? (await (await caches.open(k[0])).keys()).map((r) => r.url) : [])),
      scripts: [...document.scripts].map((s) => s.src),
    }));
    throw new Error(`Le jeu n'a pas démarré hors ligne.\n${JSON.stringify({ state, failed, errors }, null, 2)}`);
  }
  await context.setOffline(false);
  // Hors ligne, seules les requêtes absentes du cache peuvent échouer : aucune ne doit bloquer le jeu.
  expect(errors.filter((e) => !e.includes('ERR_INTERNET_DISCONNECTED'))).toEqual([]);
});
