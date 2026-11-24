/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 */
import type { VideoPreferences } from '../video/VideoCallController';

const MIC_ENABLED_KEY = 'videoMicEnabled';

const CAMERA_ENABLED_KEY = 'videoCameraEnabled';

/** A stored 'true' or 'false', or the fallback when nothing (or nothing readable) is stored */
function storedFlag(key: string, fallback: boolean): boolean {
  try {
    const stored = window.localStorage.getItem(key);
    return stored === null ? fallback : stored === 'true';
  } catch {
    return fallback;
  }
}

/**
 * Whether the microphone and camera were on the last time this browser joined a town. Both
 * start on the first time.
 */
export function storedVideoPreferences(): VideoPreferences {
  return {
    micEnabled: storedFlag(MIC_ENABLED_KEY, true),
    cameraEnabled: storedFlag(CAMERA_ENABLED_KEY, true),
  };
}

/**
 * Remembers whether the microphone and camera are on, for the next visit. Storage that is full
 * or blocked (a private window) is ignored.
 *
 * @param preferences whether each device is on
 */
export function storeVideoPreferences(preferences: VideoPreferences): void {
  try {
    window.localStorage.setItem(MIC_ENABLED_KEY, String(preferences.micEnabled));
    window.localStorage.setItem(CAMERA_ENABLED_KEY, String(preferences.cameraEnabled));
  } catch {
    // nothing to do: the defaults apply next time
  }
}
