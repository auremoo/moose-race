/**
 * Panneau des réglages : son, vibrations, accessibilité (taille du texte, contraste, animations),
 * fantôme, et export / import de la sauvegarde. Chaque changement est écrit tout de suite.
 */
import type { SoundEngine } from '../audio/sound';
import { exportSave, importSave, writeSave, type SaveData } from '../meta/settings';
import { t } from '../ui/i18n';

export interface SettingsPanelDeps {
  save: SaveData;
  sound: SoundEngine;
  /** Le réglage du fantôme a changé. */
  onGhost(): void;
  toast(text: string): void;
}

/** Réglages à cocher gérés par ce panneau. */
type BoolKey = 'soundOn' | 'musicOn' | 'hapticsOn' | 'ghostOn' | 'highContrast' | 'reduceMotion';

const root = document.documentElement;

/** Reporte sur la page les réglages d'affichage de la sauvegarde. */
function applyDisplay(save: SaveData): void {
  root.classList.toggle('reduce-motion', save.reduceMotion);
  root.classList.toggle('high-contrast', save.highContrast);
  root.style.setProperty('--ui-scale', String(save.uiScale));
  // Le HUD de course est moins agrandi que les menus pour garder sa ligne du haut à l'écran.
  root.style.setProperty('--hud-scale', String(Math.min(save.uiScale, 1.12)));
  document.querySelectorAll<HTMLElement>('[data-scale]').forEach((b) => b.classList.toggle('on', Number(b.dataset.scale) === save.uiScale));
}

/** Reporte sur le moteur audio les réglages de son de la sauvegarde. */
function applySound(save: SaveData, sound: SoundEngine): void {
  sound.sfxOn = save.soundOn;
  sound.musicOn = save.musicOn;
  sound.hapticsOn = save.hapticsOn;
  sound.applyToggles();
}

export interface SettingsPanel {
  /** Textes dépendant de la langue. */
  applyTexts(): void;
}

export function bindSettingsPanel({ save, sound, onGhost, toast }: SettingsPanelDeps): SettingsPanel {
  const soundBtn = document.getElementById('btn-sound-toggle') as HTMLButtonElement;
  const refreshSoundButton = () => (soundBtn.textContent = save.soundOn || save.musicOn ? t('soundOn') : t('soundOff'));

  sound.sfxOn = save.soundOn;
  sound.musicOn = save.musicOn;
  sound.hapticsOn = save.hapticsOn;
  applyDisplay(save);

  const checks = new Map<BoolKey, HTMLInputElement>();
  const bindCheck = (id: string, key: BoolKey, after: () => void) => {
    const el = document.getElementById(id) as HTMLInputElement;
    checks.set(key, el);
    el.checked = save[key];
    el.addEventListener('change', () => {
      save[key] = el.checked;
      after();
      writeSave(save);
      refreshSoundButton();
    });
  };
  const soundChanged = () => applySound(save, sound);
  bindCheck('chk-sound', 'soundOn', soundChanged);
  bindCheck('chk-music', 'musicOn', soundChanged);
  bindCheck('chk-haptics', 'hapticsOn', soundChanged);
  bindCheck('chk-ghost', 'ghostOn', onGhost);
  bindCheck('chk-contrast', 'highContrast', () => applyDisplay(save));
  bindCheck('chk-motion', 'reduceMotion', () => applyDisplay(save));
  // Vibrations : réglage masqué si le navigateur n'a pas l'API (cas de tous les navigateurs sur iPhone).
  if (!('vibrate' in navigator)) checks.get('hapticsOn')?.closest('label')?.setAttribute('hidden', '');

  // Taille du texte : l'interface (HUD, menus) est agrandie, la scène 3D ne change pas.
  document.querySelectorAll<HTMLButtonElement>('[data-scale]').forEach((b) =>
    b.addEventListener('click', () => {
      save.uiScale = Number(b.dataset.scale);
      writeSave(save);
      applyDisplay(save);
    }),
  );

  // Bouton de la pause : coupe ou remet d'un coup bruitages et musique.
  refreshSoundButton();
  soundBtn.addEventListener('click', () => {
    const on = !(save.soundOn || save.musicOn);
    save.soundOn = save.musicOn = on;
    applySound(save, sound);
    checks.get('soundOn')!.checked = on;
    checks.get('musicOn')!.checked = on;
    writeSave(save);
    refreshSoundButton();
  });

  // Export et import de la sauvegarde (le navigateur peut effacer le stockage local).
  document.getElementById('btn-export')?.addEventListener('click', () => {
    const blob = new Blob([exportSave(save)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `panache-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  const fileInput = document.getElementById('file-import') as HTMLInputElement;
  document.getElementById('btn-import')?.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    const loaded = importSave(await f.text());
    if (!loaded) {
      toast(t('importFailed'));
      return;
    }
    Object.assign(save, loaded);
    writeSave(save);
    toast(t('imported'));
    setTimeout(() => location.reload(), 600);
  });

  return { applyTexts: refreshSoundButton };
}
