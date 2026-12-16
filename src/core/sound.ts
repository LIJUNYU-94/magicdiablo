import { ASSETS, assetUrl } from './dataLoader';

export type SoundKey = keyof typeof ASSETS.audio;

class SoundManager {
  private muted = false;
  private cache = new Map<SoundKey, HTMLAudioElement>();

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  play(key: SoundKey) {
    if (this.muted) return;
    try {
      const url = assetUrl(ASSETS.audio[key]);
      const audio = new Audio(url);
      audio.volume = key === 'drop_high_rune' || key === 'bonus_trigger' ? 0.65 : 0.45;
      void audio.play().catch(() => {
        // Ignore autoplay restrictions before first user interaction
      });
    } catch {
      // Safe fallback in non-browser environments
    }
  }
}

export const sound = new SoundManager();

