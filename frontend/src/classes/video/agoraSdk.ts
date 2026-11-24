/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 *
 * The one place that loads the Agora Web SDK, so tests never load it (they mock this module or
 * hand VideoCallController a fake). The SDK needs a browser; the app is rendered client side only
 * (pages/index.tsx turns server rendering off).
 */
import AgoraRTC from 'agora-rtc-sdk-ng';
import type { VideoSdk } from './VideoCallController';

/** Agora's log level for errors only; by default the SDK logs every step to the console */
const AGORA_LOG_LEVEL_ERROR = 3;

AgoraRTC.setLogLevel(AGORA_LOG_LEVEL_ERROR);

/** The Agora SDK, as the video call uses it */
export const agoraSdk: VideoSdk = AgoraRTC;

/** Whether this browser can run an Agora call (WebRTC in a secure context) */
export function isVideoSupported(): boolean {
  return AgoraRTC.checkSystemRequirements();
}
