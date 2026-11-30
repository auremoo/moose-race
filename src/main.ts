// Panache (Moose Race) — Auteur : Aurélien Moote - Moo - 2026 — Licence MIT
/**
 * Point d'entrée : relie entrées → simulation (pas fixe 60 Hz) → rendu interpolé → interface.
 */
// Polices hébergées avec le jeu (licence OFL) : pas d'appel à Google, jeu complet hors ligne.
import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import './ui/styles.css';
import { accessoryById, balance, courses, trackById, tracks, type CourseDef, type DifficultyId } from './data';
import { InputManager } from './input/input';
import { coinsFor, FIRST_WIN_BONUS, firstWinKey, isPodium } from './meta/economy';
import { loadSave, writeSave } from './meta/settings';
import { trackSignature } from './sim/track';
import { ghostPose, GhostRecorder, loadGhost, saveGhost } from './meta/ghost';
import { DAILY_BONUS, dailyFor, dailyRewardOpen, type DailyChallenge } from './meta/daily';
import { assistCommand } from './sim/assist';
import { NO_COMMANDS } from './sim/moose';
import { accessoryOf } from './meta/accessories';
import { recordRace, type RaceRewards } from './meta/rewards';
import { recordPodium } from './meta/progress';
import { pruneStaleRecords } from './meta/records';
import { createRace, estimatedFinishTime, raceTime, standings, stepRace, type Race } from './sim/race';
import { buildEntrants } from './sim/roster';
import { GameView, type Pose } from './render/view';
import { Hud } from './ui/hud';
import { detectLang, getLang, setLang, t } from './ui/i18n';
import { Menus } from './ui/menus';
import { Tutorial } from './ui/tutorial';
import { SoundEngine } from './audio/sound';
import { preloadModels } from './render/models';
import { registerServiceWorker } from './app/pwa';
import { createRaceSounds } from './app/raceSounds';
import { ReplayBuffer } from './app/replayBuffer';
import { bindSettingsPanel } from './app/settingsPanel';

const save = loadSave();
// Records enregistrés sur un ancien tracé (circuit régénéré) : écartés, avec un message plus bas.
const staleRecords = pruneStaleRecords(
  save,
  (id) => {
    const d = trackById(id);
    return d ? trackSignature(d) : undefined;
  },
  (id) => courses.find((c) => c.trackId === id)?.laps,
);
if (staleRecords.length) writeSave(save);
const sound = new SoundEngine();
// iOS n'autorise le son qu'après un geste de l'utilisateur.
const unlockAudio = () => sound.unlock();
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);
setLang(save.lang ?? detectLang());
let course: CourseDef = courses[0];
let trackDef = trackById(course.trackId ?? '') ?? tracks[0];
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const zone = document.getElementById('steer-zone') as HTMLElement;

let difficulty: DifficultyId = save.difficulty;
let botCount = save.botCount;
let mode: 'classique' | 'special' = save.mode;

/** Défi du jour en cours (null pour une course normale). */
let daily: DailyChallenge | null = null;

/** Outil de test : ?meteo=pluie|brouillard|clair force la météo. */
const forcedWeather = ((w) => (w === 'pluie' || w === 'brouillard' || w === 'clair' ? w : undefined))(
  new URLSearchParams(location.search).get('meteo'),
);

function newRace(): Race {
  const seed = daily ? daily.seed : 1 + save.raceCount * 7919;
  const entrants = buildEntrants({
    playerName: t('you'),
    playerMooseId: save.activeMoose,
    playerLevel: save.levels[save.activeMoose] ?? 1,
    difficulty,
    botCount,
    seed,
    balance,
    playerAccessory: accessoryOf(save, save.activeMoose).id,
  });
  return createRace(trackDef, balance, {
    seed,
    laps: course.laps,
    entrants,
    difficulty,
    mode,
    biome: course.biome,
    weather: forcedWeather,
  });
}

let race: Race = newRace();
const ghostRec = new GhostRecorder();
/** Dernières images de la course (2,5 s), pour le ralenti de l'arrivée. */
const replay = new ReplayBuffer();
replay.reset(race.racers.length);
/** Affiche le fantôme du record de ce circuit, s'il existe et si le réglage est actif. */
function applyGhost(): void {
  const g = save.ghostOn ? loadGhost(trackDef.id, race.laps, trackSignature(trackDef)) : null;
  view.setGhost(g ? (time) => ghostPose(g, time) : null);
}
const view = new GameView(canvas, race, balance);
const input = new InputManager(zone, { ...balance.input, sensitivity: save.sensitivity }, document.getElementById('pedals'));
let debug = save.debug || new URLSearchParams(location.search).has('debug');
view.setDebug(debug);

let paused = true;
let onHome = true;
let resultsShown = false;
/** Poses du pas de simulation précédent, pour l'interpolation du rendu. */
const prev: Pose[] = [];
function syncPrev(): void {
  prev.length = race.racers.length;
  for (let i = 0; i < prev.length; i++) {
    const m = race.racers[i].moose;
    const p = (prev[i] ??= { x: 0, y: 0, heading: 0 });
    p.x = m.x;
    p.y = m.y;
    p.heading = m.heading;
  }
}
syncPrev();

const hud = new Hud(
  zone,
  race,
  {
    onPause: () => setPaused(true),
    onResume: () => setPaused(false),
    onRestart: () => restart(),
    onQuit: () => {
      stopTutorial();
      restart();
      paused = true;
      menus.show('home');
    },
    onSensitivity: (v) => {
      save.sensitivity = v;
      input.setSensitivity(v);
      writeSave(save);
    },
    onDebug: (on) => {
      debug = on;
      save.debug = on;
      view.setDebug(on);
      writeSave(save);
    },
    onIdealLine: (on) => {
      save.idealLine = on;
      view.setIdealLine(lineVisible());
      writeSave(save);
    },
    onLefty: (on) => {
      save.lefty = on;
      input.reset();
      writeSave(save);
    },
    onLang: (l) => {
      setLang(l);
      save.lang = l;
      writeSave(save);
      menus.applyTexts();
      settings.applyTexts();
    },
  },
  save.sensitivity,
  debug,
  save.idealLine,
  save.lefty,
);
/** Ligne idéale : selon le réglage, et masquée par défaut en Difficile. */
function lineVisible(): boolean {
  return save.idealLine && balance.difficulties[difficulty].idealLine;
}
view.setIdealLine(lineVisible());
const menus = new Menus(save, {
  snapshot: (look) => view.snapshotMoose(look),
  onStart: (c, setup) => {
    const def = trackById(c.trackId ?? '');
    if (!def) return;
    const changed = def.id !== trackDef.id;
    daily = null;
    course = c;
    trackDef = def;
    difficulty = setup.difficulty;
    botCount = setup.botCount;
    mode = setup.mode;
    save.mode = mode;
    save.difficulty = difficulty;
    save.botCount = botCount;
    menus.show(null);
    restart(changed);
  },
  onTutorial: () => startTutorial(),
  onDaily: () => {
    const d = dailyFor(save);
    const def = trackById(d.course.trackId ?? '');
    if (!def) return;
    const changed = def.id !== trackDef.id;
    daily = d;
    course = d.course;
    trackDef = def;
    difficulty = d.difficulty;
    botCount = d.botCount;
    mode = d.mode;
    menus.show(null);
    restart(changed);
  },
  onCollectionChange: () => {
    // Nouvel orignal actif ou nouveau niveau : la vitrine et la prochaine course en tiennent compte.
    race = newRace();
    syncPrev();
    view.setRace(race, false);
  },
  onScreen: (screen) => {
    onHome = screen !== null;
    view.setShowcase(onHome);
    if (onHome) {
      paused = true;
      hud.showPause(false);
      hud.hideResults();
    }
  },
});
menus.show('home');

// Didacticiel : course guidée en solo, sur la Prairie tranquille, en Facile.
const tutorial = new Tutorial(() => {
  save.tutorialDone = true;
  writeSave(save);
});
function stopTutorial(): void {
  tutorial.stop();
}
function startTutorial(): void {
  const c = courses.find((x) => x.id === 'prairie-tranquille') ?? courses[0];
  const def = trackById(c.trackId ?? '')!;
  const changed = def.id !== trackDef.id;
  daily = null;
  course = { ...c, laps: 1 };
  trackDef = def;
  difficulty = 'facile';
  botCount = 0;
  mode = 'classique';
  menus.show(null);
  restart(changed);
  tutorial.start();
}

document.getElementById('btn-improve')?.addEventListener('click', () => {
  menus.show('enclos');
  menus.collection.openDetail(save.activeMoose, 'enclos');
});

// Réglages : son, vibrations, accessibilité, fantôme, export et import de la sauvegarde.
const settings = bindSettingsPanel({ save, sound, onGhost: applyGhost, toast: (m) => menus.toast(m) });

function setPaused(p: boolean): void {
  if (resultsShown || onHome) return;
  paused = p;
  input.reset();
  hud.showPause(p);
  last = performance.now();
}

function restart(trackChanged = false): void {
  save.raceCount++;
  writeSave(save);
  race = newRace();
  syncPrev();
  view.setRace(race, trackChanged);
  view.setIdealLine(lineVisible());
  ghostRec.reset();
  replay.reset(race.racers.length);
  applyGhost();
  resultsShown = false;
  hud.showPodiumTitle(false);
  hud.hideResults();
  hud.resetHint(save.raceCount < 3);
  paused = false;
  hud.showPause(false);
  input.reset();
  acc = 0;
  last = performance.now();
}

/** Pièces du didacticiel, quelle que soit la place. */
const TUTORIAL_COINS = 20;
const NO_REWARDS: RaceRewards = { chest: null, chestStored: false, chestCoins: 0, unlocked: [] };

function onFinish(): void {
  const r = race.racers[0];
  // Classement à l'arrivée du joueur, pièces selon la formule du cahier.
  const order = standings(race);
  const rank = order.indexOf(0) + 1;
  const N = race.racers.length;
  // Le didacticiel se court en 1 tour : ce n'est pas une course officielle. Il rapporte 20 pièces, sans
  // record, ni coffre, ni compte dans les objectifs.
  const official = race.laps === (courses.find((c) => c.id === course.id)?.laps ?? race.laps);
  const tutorialRace = !official;
  let coins = tutorialRace
    ? TUTORIAL_COINS
    : coinsFor(rank, N, balance.difficulties[difficulty].coinMul, mode === 'special' ? balance.special.coinMul : 1);
  const key = firstWinKey(trackDef.id, difficulty);
  let bonus = 0;
  if (rank === 1) sound.brame();
  if (!tutorialRace && rank === 1 && N > 1 && !save.firstWins.includes(key)) {
    bonus = FIRST_WIN_BONUS;
    save.firstWins.push(key);
  }
  // Défi du jour : bonus à la première arrivée du jour.
  const dailyFirst = !!daily && !tutorialRace && dailyRewardOpen(save, daily.key);
  if (daily && dailyFirst) {
    bonus += DAILY_BONUS;
    save.dailyDone = [...save.dailyDone.slice(-29), daily.key];
    menus.toast(t('dailyBonus').replace('{n}', String(DAILY_BONUS)));
  }
  coins += bonus;
  // Coffre au podium, compteurs d'objectifs, accessoires débloqués.
  const rewards = tutorialRace ? NO_REWARDS : recordRace(save, rank, N, dailyFirst);
  // Podium : débloque le circuit suivant (seulement si celui-ci était déjà ouvert).
  const newCourse = !tutorialRace && isPodium(rank, N) ? recordPodium(save, course.id) : null;
  if (newCourse) menus.toast(t('courseUnlocked').replace('{name}', newCourse.name));
  for (const id of rewards.unlocked) menus.toast(t('newAcc').replace('{name}', accessoryById(id).name[getLang()]));
  save.coins += coins;
  const results = order.map((i) => ({
    name: race.racers[i].name,
    rating: race.racers[i].rating,
    coat: race.racers[i].coat,
    time: estimatedFinishTime(race, race.racers[i]),
    isPlayer: i === 0,
  }));
  const bestLap = Math.min(...r.lapTimes);
  const prevBest = save.bestTimes[trackDef.id];
  const record = official && (prevBest === undefined || r.finishTime < prevBest);
  const sig = trackSignature(trackDef);
  if (record) {
    save.bestTimes[trackDef.id] = r.finishTime;
    // Nouveau record : la trajectoire devient le fantôme de ce circuit (même nombre de tours).
    saveGhost(ghostRec.result(trackDef.id, race.laps, r.finishTime, r.coat, sig));
  }
  if (official) {
    if (save.bestLaps[trackDef.id] === undefined || bestLap < save.bestLaps[trackDef.id]) save.bestLaps[trackDef.id] = bestLap;
    save.trackSigs[trackDef.id] = sig;
  }
  writeSave(save);
  resultsShown = true;
  // Podium 3D des trois premiers, puis l'écran des résultats.
  const finishedRace = race;
  const podiumMs = N > 1 && !save.reduceMotion ? 2600 : 0;
  // Ralenti de l'arrivée (victoire ou podium), puis podium 3D, puis résultats. Le ralenti démarre une
  // image plus tard : le cliché du photo-finish se prend sur l'image du franchissement.
  const wantReplay = N > 1 && rank <= 3 && !save.reduceMotion;
  const frames = replay.frames();
  const showResultsNow = () => {
    if (race !== finishedRace) return;
    hud.showPodiumTitle(false);
    hud.showResults(race, record, {
      rank,
      participants: N,
      coins,
      bonus,
      standings: results,
      balance: save.coins,
      photo: view.takePhoto(),
      rewards,
    });
    menus.refreshCoins();
  };
  const podiumThenResults = () => {
    if (race !== finishedRace) return;
    if (podiumMs) {
      view.showPodium(order.slice(0, 3).map((i) => race.racers[i]));
      hud.showPodiumTitle(true);
    }
    setTimeout(showResultsNow, podiumMs);
  };
  if (wantReplay) {
    setTimeout(() => {
      if (race !== finishedRace) return;
      hud.showReplay(true);
      view.startReplay(race, frames, () => {
        hud.showReplay(false);
        setTimeout(podiumThenResults, 300);
      });
    }, 60);
  } else setTimeout(podiumThenResults, 900);
}

// Pause automatique si la page passe en arrière-plan.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && race.phase !== 'finished') setPaused(true);
  sound.suspend(document.hidden);
});
window.addEventListener('resize', () => view.resize());
// Bloque le zoom par pincement et le menu contextuel sur iOS/Android.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' || e.code === 'KeyP') setPaused(!paused);
  if (e.code === 'KeyR' && !onHome && (paused || resultsShown)) restart();
});

const dt = race.dt;
let acc = 0;
let last = performance.now();
let fpsFrames = 0;
let fpsTime = 0;
let fps = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  let real = (now - last) / 1000;
  last = now;
  if (real > 0.25) real = 0.25;

  fpsFrames++;
  fpsTime += real;
  if (fpsTime >= 0.5) {
    fps = fpsFrames / fpsTime;
    fpsFrames = 0;
    fpsTime = 0;
  }

  if (!paused) {
    acc += real;
    let steps = 0;
    while (acc >= dt && steps < 8) {
      // Compte à rebours : seul l'accélérateur compte (départ parfait), l'orignal ne bouge pas encore.
      const raw = input.read(dt);
      let cmd = race.phase === 'countdown' ? { ...NO_COMMANDS, throttle: raw.throttle } : raw;
      if (tutorial.active && tutorial.update(race, cmd, dt)) {
        save.tutorialDone = true;
        writeSave(save);
        menus.toast(t('tutoDone'));
      }
      const assist = balance.difficulties[difficulty].assist;
      if (assist > 0 && race.phase === 'running') cmd = assistCommand(race, cmd, assist);
      syncPrev();
      const wasFinished = race.phase === 'finished';
      stepRace(race, [cmd]);
      if (race.phase === 'running') {
        const me = race.racers[0].moose;
        ghostRec.sample(raceTime(race), me.x, me.y, me.heading);
        if (!race.racers[0].finished) replay.record(race);
      }
      if (!wasFinished && race.phase === 'finished') onFinish();
      acc -= dt;
      steps++;
    }
    if (steps === 8) acc = 0;
  }

  const alpha = paused ? 1 : acc / dt;
  view.render(race, prev, alpha, paused && !onHome ? 0 : real);

  let dbg: string | null = null;
  if (debug) {
    const m = race.racers[0].moose;
    const R = Math.abs(m.curvature) > 1e-4 ? 1 / Math.abs(m.curvature) : Infinity;
    const Rcmd = Math.abs(m.commandedCurvature) > 1e-4 ? 1 / Math.abs(m.commandedCurvature) : Infinity;
    const vLim = Number.isFinite(Rcmd) ? Math.sqrt(balance.moose.aLat * Rcmd) : Infinity;
    const p = race.racers[0].proj;
    const k = race.track.samples[p.index].k;
    dbg = [
      `FPS      ${fps.toFixed(0)} (${view.qualityInfo})`,
      `vitesse  ${m.speed.toFixed(1)} m/s (jeu)`,
      `rayon    ${Number.isFinite(R) ? R.toFixed(0) + ' m' : '∞'}`,
      `v limite ${Number.isFinite(vLim) ? vLim.toFixed(1) + ' m/s' : '—'}`,
      `a_lat    ${m.lateralAccel.toFixed(1)} m/s²`,
      `dérapage ${m.sliding ? 'OUI' : 'non'} ${m.slip.toFixed(2)}`,
      `direct.  ${m.steer.toFixed(2)}`,
      `écart    ${p.d.toFixed(1)} m`,
      `R piste  ${Math.abs(k) > 1e-4 ? (1 / Math.abs(k)).toFixed(0) + ' m' : '∞'}`,
      `ligne    ${race.line.speed[p.index].toFixed(1)} m/s`,
      `endur.   ${(m.endurance * 100).toFixed(0)} %${m.galloping ? ' GALOP' : ''}`,
      `glisse   ${m.skidding ? 'OUI (pluie)' : 'non'}  élan ${m.boostTime.toFixed(1)} s`,
      `cordes   ${race.racers[0].cordeCount}/${race.line.apexes.length}`,
    ].join('\n');
  }
  hud.update(race, input.visual, save.bestLaps[trackDef.id], dbg);
  raceSounds(race, { onHome, paused, stride: view.playerStride() });
}

const raceSounds = createRaceSounds(sound);

// Nouvelle version publiée : bandeau qui recharge la page au toucher.
registerServiceWorker(() => {
  const b = document.getElementById('update-banner');
  if (!b) return;
  b.textContent = t('updateReady');
  b.hidden = false;
  b.addEventListener('click', () => location.reload(), { once: true });
});

// Modèles GLB éventuels : chargés une fois, puis appliqués dès la course suivante.
void preloadModels().then(() => view.setRace(race, false));

// Ralenti de l'arrivée : un toucher le passe.
document.getElementById('replay-banner')?.addEventListener('click', () => view.skipReplay());

if (staleRecords.length) menus.toast(t('recordsReset').replace('{n}', String(staleRecords.length)));

requestAnimationFrame(frame);

// Point d'accès pour le débogage depuis la console.
(window as unknown as { panache: unknown }).panache = {
  get race() {
    return race;
  },
  balance,
  view,
};
