/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 */
import { AccessToken2 } from 'agora-token/src/AccessToken2';
import AgoraVideo, {
  AgoraConnectionInfo,
  MISSING_TOKEN_NAME,
  TOKEN_LIFETIME_SEC,
} from './AgoraVideo';

// Agora App IDs and certificates are 32 hex characters; the parser checks the shape
const APP_ID = '0123456789abcdef0123456789abcdef';
const APP_CERTIFICATE = 'fedcba9876543210fedcba9876543210';

/** The RTC service inside a parsed token (the parser keeps these private fields as bytes) */
interface ParsedRtcService {
  __type: number;
  __channel_name: Buffer;
  __uid: Buffer;
  __privileges: Record<number, number>;
}

function parse(json: string): AgoraConnectionInfo {
  return JSON.parse(json) as AgoraConnectionInfo;
}

describe('AgoraVideo', () => {
  it('returns the missing marker and no connection info when no App ID is set', async () => {
    const video = new AgoraVideo('', APP_CERTIFICATE);
    expect(await video.getTokenForTown('town1', 'player1')).toBe(MISSING_TOKEN_NAME);
  });

  it('names the channel after the town and the user after the player', async () => {
    const info = parse(await new AgoraVideo(APP_ID, APP_CERTIFICATE).getTokenForTown('t1', 'p1'));
    expect(info.appId).toBe(APP_ID);
    expect(info.channel).toBe('t1');
    expect(info.uid).toBe('p1');
  });

  it('signs a token bound to exactly that channel and player', async () => {
    const info = parse(await new AgoraVideo(APP_ID, APP_CERTIFICATE).getTokenForTown('t1', 'p1'));
    expect(info.token).toEqual(expect.stringMatching(/^007/));

    const parsed = new AccessToken2();
    expect(parsed.from_string(info.token)).toBe(true);
    expect(parsed.verifySignature(APP_CERTIFICATE)).toBe(true);
    expect(parsed.verifySignature('00000000000000000000000000000000')).toBe(false);
    expect(parsed.appId.toString()).toBe(APP_ID);
    expect(parsed.expire).toBe(TOKEN_LIFETIME_SEC);
    expect(parsed.services).toHaveLength(1);
    const rtc = parsed.services[0] as ParsedRtcService;
    expect(rtc.__type).toBe(1); // the RTC service
    expect(rtc.__channel_name.toString()).toBe('t1');
    expect(rtc.__uid.toString()).toBe('p1');
    // join, publish audio, publish video, publish data: all for the token's lifetime
    expect(Object.keys(rtc.__privileges).sort()).toEqual(['1', '2', '3', '4']);
  });

  it('gives every player a different token', async () => {
    const video = new AgoraVideo(APP_ID, APP_CERTIFICATE);
    const first = parse(await video.getTokenForTown('t1', 'p1'));
    const second = parse(await video.getTokenForTown('t1', 'p2'));
    expect(first.token).not.toEqual(second.token);
  });

  it('sends a null token for a project without a certificate (Agora testing mode)', async () => {
    const info = parse(await new AgoraVideo(APP_ID, '').getTokenForTown('t1', 'p1'));
    expect(info.token).toBeNull();
    expect(info.channel).toBe('t1');
  });

  it('reads its configuration from the environment once', () => {
    expect(AgoraVideo.getInstance()).toBe(AgoraVideo.getInstance());
  });
});
