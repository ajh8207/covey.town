/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 */
import EventEmitter from 'events';
import type { IAgoraRTCClient, ICameraVideoTrack, IMicrophoneAudioTrack } from 'agora-rtc-sdk-ng';
import VideoCallController, { VideoSdk } from './VideoCallController';
import { videoConnectionInfoFrom } from './VideoConnectionInfo';

const TOKEN = JSON.stringify({ appId: 'app', channel: 'town1', uid: 'me', token: 'signed' });

/** A local or remote track: records whether it is on and whether it plays */
class FakeTrack {
  public enabled = true;

  public closed = false;

  public playing = false;

  public setEnabled = jest.fn(async (enabled: boolean) => {
    this.enabled = enabled;
  });

  public close = jest.fn(() => {
    this.closed = true;
  });

  public play = jest.fn(() => {
    this.playing = true;
  });

  public stop = jest.fn(() => {
    this.playing = false;
  });

  public volume = 100;

  public setVolume = jest.fn((volume: number) => {
    this.volume = volume;
  });

  /** Stands in for the browser's track; the fake mixer only compares it */
  public readonly mediaStreamTrack = { id: `track-${Math.random()}` };

  public getMediaStreamTrack = jest.fn(() => this.mediaStreamTrack);
}

/** Records the voices the call hands to it and each one's latest mix */
class FakeMixer {
  public playing = new Map<string, unknown>();

  public mixes = new Map<string, { volume: number; pan: number }>();

  public attach = jest.fn((playerID: string, track: unknown) => {
    this.playing.set(playerID, track);
  });

  public detach = jest.fn((playerID: string) => {
    this.playing.delete(playerID);
  });

  public setMix = jest.fn((playerID: string, mix: { volume: number; pan: number }) => {
    this.mixes.set(playerID, mix);
  });

  public close = jest.fn();
}

/** A remote user as the SDK shows it */
interface FakeRemoteUser {
  uid: string;
  hasAudio: boolean;
  hasVideo: boolean;
  audioTrack?: FakeTrack;
  videoTrack?: FakeTrack;
}

/** The Agora client: keeps remote users, published tracks and subscriptions */
class FakeClient extends EventEmitter {
  public remoteUsers: FakeRemoteUser[] = [];

  public localTracks: FakeTrack[] = [];

  public join = jest.fn(async () => 'me');

  public leave = jest.fn(async () => {});

  public publish = jest.fn(async (tracks: FakeTrack[]) => {
    this.localTracks.push(...tracks);
  });

  public subscribe = jest.fn(async (user: FakeRemoteUser, kind: 'audio' | 'video') => {
    const track = new FakeTrack();
    if (kind === 'audio') {
      user.audioTrack = track;
    } else {
      user.videoTrack = track;
    }
    return track;
  });

  public unsubscribe = jest.fn(async (user: FakeRemoteUser, kind: 'audio' | 'video') => {
    if (kind === 'audio') {
      user.audioTrack = undefined;
    } else {
      user.videoTrack = undefined;
    }
  });

  /** A player joins the channel and publishes what they have */
  public addRemote(uid: string, media = { audio: true, video: true }): FakeRemoteUser {
    const user: FakeRemoteUser = { uid, hasAudio: media.audio, hasVideo: media.video };
    this.remoteUsers.push(user);
    this.emit('user-joined', user);
    if (media.audio) this.emit('user-published', user, 'audio');
    if (media.video) this.emit('user-published', user, 'video');
    return user;
  }

  /** A player leaves the channel */
  public removeRemote(uid: string): void {
    const user = this.remoteUsers.find(remote => remote.uid === uid);
    this.remoteUsers = this.remoteUsers.filter(remote => remote.uid !== uid);
    this.emit('user-left', user, 'Quit');
  }

  /** Which media this client receives from a player */
  public receivedFrom(uid: string): string[] {
    const user = this.remoteUsers.find(remote => remote.uid === uid);
    const kinds: string[] = [];
    if (user?.audioTrack) kinds.push('audio');
    if (user?.videoTrack) kinds.push('video');
    return kinds;
  }
}

/** The SDK: one client, and devices that work unless told otherwise */
function fakeSdk(options: { micFails?: boolean; cameraFails?: boolean } = {}) {
  const client = new FakeClient();
  const microphone = new FakeTrack();
  const camera = new FakeTrack();
  const sdk = {
    createClient: jest.fn(() => client as unknown as IAgoraRTCClient),
    createMicrophoneAudioTrack: jest.fn(async () => {
      if (options.micFails) throw new Error('NotAllowedError');
      return microphone as unknown as IMicrophoneAudioTrack;
    }),
    createCameraVideoTrack: jest.fn(async () => {
      if (options.cameraFails) throw new Error('NotFoundError');
      return camera as unknown as ICameraVideoTrack;
    }),
  };
  return { sdk: sdk as unknown as VideoSdk & typeof sdk, client, microphone, camera };
}

/** Lets the queued subscription changes run */
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

function newCall(sdk: VideoSdk, micEnabled = true, cameraEnabled = true) {
  return new VideoCallController(sdk, { micEnabled, cameraEnabled });
}

describe('videoConnectionInfoFrom', () => {
  it('reads the four fields the server sends', () => {
    expect(videoConnectionInfoFrom(TOKEN)).toEqual({
      appId: 'app',
      channel: 'town1',
      uid: 'me',
      token: 'signed',
    });
  });
  it('accepts a null token (Agora testing mode)', () => {
    const info = videoConnectionInfoFrom(
      JSON.stringify({ appId: 'app', channel: 't', uid: 'me', token: null }),
    );
    expect(info?.token).toBeNull();
  });
  it.each([
    ['the missing marker', 'missing'],
    ['an empty string', ''],
    ['undefined', undefined],
    ['a JSON number', '42'],
    ['no channel', JSON.stringify({ appId: 'app', uid: 'me', token: null })],
    ['a numeric token', JSON.stringify({ appId: 'a', channel: 'c', uid: 'u', token: 7 })],
  ])('rejects %s', (_name, token) => {
    expect(videoConnectionInfoFrom(token)).toBeUndefined();
  });
});

describe('VideoCallController', () => {
  describe('joining', () => {
    it('is unavailable and creates no client when the server has no video', async () => {
      const { sdk } = fakeSdk();
      const call = newCall(sdk);
      await call.join('missing');
      expect(call.snapshot.state).toBe('unavailable');
      expect(sdk.createClient).not.toHaveBeenCalled();
    });

    it("joins the town's channel as this player with the signed token", async () => {
      const { sdk, client } = fakeSdk();
      const call = newCall(sdk);
      await call.join(TOKEN);
      expect(client.join).toHaveBeenCalledWith('app', 'town1', 'signed', 'me');
      expect(call.snapshot.state).toBe('connected');
    });

    it('publishes the microphone and camera when both are on', async () => {
      const { sdk, client, microphone, camera } = fakeSdk();
      await newCall(sdk).join(TOKEN);
      await settle();
      expect(client.localTracks).toEqual([microphone, camera]);
    });

    it('does not publish a device that is off, and publishes it once it is turned on', async () => {
      const { sdk, client, microphone, camera } = fakeSdk();
      const call = newCall(sdk, true, false);
      await call.join(TOKEN);
      await settle();
      expect(camera.enabled).toBe(false);
      expect(client.localTracks).toEqual([microphone]);

      await call.setCameraEnabled(true);
      expect(camera.enabled).toBe(true);
      expect(client.localTracks).toEqual([microphone, camera]);
      expect(call.snapshot.isCameraEnabled).toBe(true);
    });

    it('does not publish a track twice when it is switched off and on again', async () => {
      const { sdk, client, microphone } = fakeSdk();
      const call = newCall(sdk);
      await call.join(TOKEN);
      await settle();
      await call.setMicEnabled(false);
      expect(microphone.enabled).toBe(false);
      await call.setMicEnabled(true);
      expect(client.publish).toHaveBeenCalledTimes(1);
      expect(microphone.enabled).toBe(true);
    });

    it('still joins and publishes the camera when the microphone cannot be opened', async () => {
      const { sdk, client, camera } = fakeSdk({ micFails: true });
      const call = newCall(sdk);
      await call.join(TOKEN);
      await settle();
      expect(call.snapshot.hasMicrophone).toBe(false);
      expect(call.snapshot.mediaError?.message).toBe('NotAllowedError');
      expect(client.localTracks).toEqual([camera]);
    });

    it('opens the devices once even when asked several times', async () => {
      const { sdk } = fakeSdk();
      const call = newCall(sdk);
      await Promise.all([call.prepareLocalTracks(), call.prepareLocalTracks(), call.join(TOKEN)]);
      expect(sdk.createMicrophoneAudioTrack).toHaveBeenCalledTimes(1);
      expect(sdk.createCameraVideoTrack).toHaveBeenCalledTimes(1);
    });

    it('joins without waiting for a camera prompt the player has not answered', async () => {
      const { sdk, client } = fakeSdk();
      sdk.createMicrophoneAudioTrack.mockReturnValueOnce(new Promise(() => {}));
      const call = newCall(sdk);
      await call.join(TOKEN);
      expect(call.snapshot.state).toBe('connected');
      expect(client.publish).not.toHaveBeenCalled();
    });

    it('turns off devices that finish opening after the player left', async () => {
      const { sdk, microphone, camera } = fakeSdk();
      let openMicrophone: (track: IMicrophoneAudioTrack) => void = () => {};
      sdk.createMicrophoneAudioTrack.mockReturnValueOnce(
        new Promise(resolve => {
          openMicrophone = resolve;
        }),
      );
      const call = newCall(sdk);
      const preparing = call.prepareLocalTracks();
      await call.leave();
      openMicrophone(microphone as unknown as IMicrophoneAudioTrack);
      await preparing;
      expect(microphone.closed && camera.closed).toBe(true);
      expect(call.snapshot.hasMicrophone).toBe(false);
    });

    it('ends disconnected and rethrows when the SDK refuses to join', async () => {
      const { sdk, client } = fakeSdk();
      client.join.mockRejectedValueOnce(new Error('CAN_NOT_GET_GATEWAY_SERVER'));
      const call = newCall(sdk);
      await expect(call.join(TOKEN)).rejects.toThrow('CAN_NOT_GET_GATEWAY_SERVER');
      expect(call.snapshot.state).toBe('disconnected');
    });
  });

  describe('who is received', () => {
    it('receives nothing from a player who is not in range', async () => {
      const { sdk, client } = fakeSdk();
      const call = newCall(sdk);
      await call.join(TOKEN);
      client.addRemote('far');
      await settle();
      expect(client.subscribe).not.toHaveBeenCalled();
      expect(call.snapshot.remoteUsers).toEqual([]);
    });

    it("receives and plays a player's audio and video once they are in range", async () => {
      const { sdk, client } = fakeSdk();
      const call = newCall(sdk);
      await call.join(TOKEN);
      const near = client.addRemote('near');
      call.setAudibleUsers(['near']);
      await settle();
      expect(client.receivedFrom('near')).toEqual(['audio', 'video']);
      expect(near.audioTrack?.playing).toBe(true);
      expect(call.snapshot.remoteUsers).toEqual([
        { id: 'near', videoTrack: near.videoTrack, isHeard: true },
      ]);
    });

    it('subscribes straight away to a player in range who publishes later', async () => {
      const { sdk, client } = fakeSdk();
      const call = newCall(sdk);
      await call.join(TOKEN);
      call.setAudibleUsers(['late']);
      client.addRemote('late', { audio: true, video: false });
      await settle();
      expect(client.receivedFrom('late')).toEqual(['audio']);
      expect(call.snapshot.remoteUsers[0].videoTrack).toBeUndefined();
    });

    it('stops receiving a player who leaves the list (a new ghost, for the living)', async () => {
      const { sdk, client } = fakeSdk();
      const call = newCall(sdk);
      await call.join(TOKEN);
      client.addRemote('victim');
      client.addRemote('crewmate');
      call.setAudibleUsers(['victim', 'crewmate']);
      await settle();
      expect(client.receivedFrom('victim')).toEqual(['audio', 'video']);

      call.setAudibleUsers(['crewmate']);
      await settle();
      expect(client.receivedFrom('victim')).toEqual([]);
      expect(client.unsubscribe).toHaveBeenCalledTimes(2);
      expect(client.receivedFrom('crewmate')).toEqual(['audio', 'video']);
      expect(call.snapshot.remoteUsers.map(user => user.id)).toEqual(['crewmate']);
    });

    it('ends on the last list when the list changes faster than subscriptions finish', async () => {
      const { sdk, client } = fakeSdk();
      const call = newCall(sdk);
      await call.join(TOKEN);
      client.addRemote('p');
      call.setAudibleUsers(['p']);
      call.setAudibleUsers([]);
      call.setAudibleUsers(['p']);
      call.setAudibleUsers([]);
      await settle();
      expect(client.receivedFrom('p')).toEqual([]);
      expect(call.snapshot.remoteUsers).toEqual([]);
    });

    it('subscribes to players already in the channel when it joins', async () => {
      const { sdk, client } = fakeSdk();
      client.remoteUsers.push({ uid: 'early', hasAudio: true, hasVideo: true });
      const call = newCall(sdk);
      call.setAudibleUsers(['early']);
      await call.join(TOKEN);
      await settle();
      expect(client.receivedFrom('early')).toEqual(['audio', 'video']);
    });

    it('forgets a player who leaves the channel', async () => {
      const { sdk, client } = fakeSdk();
      const call = newCall(sdk);
      await call.join(TOKEN);
      client.addRemote('gone');
      call.setAudibleUsers(['gone']);
      await settle();
      client.removeRemote('gone');
      await settle();
      expect(call.snapshot.remoteUsers).toEqual([]);
    });

    it('forgets a track the remote player stops publishing', async () => {
      const { sdk, client } = fakeSdk();
      const call = newCall(sdk);
      await call.join(TOKEN);
      const user = client.addRemote('cam');
      call.setAudibleUsers(['cam']);
      await settle();
      user.hasVideo = false;
      user.videoTrack = undefined;
      client.emit('user-unpublished', user, 'video');
      expect(call.snapshot.remoteUsers).toEqual([
        { id: 'cam', videoTrack: undefined, isHeard: true },
      ]);
    });

    it('receives video from the listed few only, and audio from everyone heard', async () => {
      const { sdk, client } = fakeSdk();
      const call = newCall(sdk);
      await call.join(TOKEN);
      client.addRemote('close');
      client.addRemote('across');
      call.setAudibleUsers(['close', 'across'], ['close']);
      await settle();
      expect(client.receivedFrom('close')).toEqual(['audio', 'video']);
      expect(client.receivedFrom('across')).toEqual(['audio']);

      call.setAudibleUsers(['close', 'across'], ['across']);
      await settle();
      expect(client.receivedFrom('close')).toEqual(['audio']);
      expect(client.receivedFrom('across')).toEqual(['audio', 'video']);
    });

    it('never receives video from a player who is not heard', async () => {
      const { sdk, client } = fakeSdk();
      const call = newCall(sdk);
      await call.join(TOKEN);
      client.addRemote('ghost');
      call.setAudibleUsers([], ['ghost']);
      await settle();
      expect(client.subscribe).not.toHaveBeenCalled();
    });

    it('reports a failed subscription without throwing', async () => {
      const { sdk, client } = fakeSdk();
      client.subscribe.mockRejectedValueOnce(new Error('network'));
      const call = newCall(sdk);
      const onError = jest.fn();
      call.on('callError', onError);
      await call.join(TOKEN);
      client.addRemote('p');
      call.setAudibleUsers(['p']);
      await settle();
      expect(onError).toHaveBeenCalledWith(new Error('network'));
    });
  });

  describe('spatial voices', () => {
    function mixedCall() {
      const fake = fakeSdk();
      const mixer = new FakeMixer();
      const call = new VideoCallController(
        fake.sdk,
        { micEnabled: true, cameraEnabled: true },
        mixer,
      );
      return { ...fake, mixer, call };
    }

    it('hands a received voice to the mixer instead of playing it centred', async () => {
      const { client, mixer, call } = mixedCall();
      await call.join(TOKEN);
      const user = client.addRemote('p');
      call.setAudibleUsers(['p']);
      await settle();
      expect(mixer.playing.get('p')).toBe(user.audioTrack?.mediaStreamTrack);
      expect(user.audioTrack?.playing).toBe(false);
    });

    it('starts a voice at the mix set before it arrived, then follows each change', async () => {
      const { client, mixer, call } = mixedCall();
      await call.join(TOKEN);
      call.setSpatialMix('p', { volume: 0.3, pan: -0.5 });
      client.addRemote('p');
      call.setAudibleUsers(['p']);
      await settle();
      expect(mixer.mixes.get('p')).toEqual({ volume: 0.3, pan: -0.5 });

      call.setSpatialMix('p', { volume: 0.9, pan: 0.2 });
      expect(mixer.mixes.get('p')).toEqual({ volume: 0.9, pan: 0.2 });
    });

    it('stops a voice when its player drops off the list, stops publishing or leaves', async () => {
      const { client, mixer, call } = mixedCall();
      await call.join(TOKEN);
      client.addRemote('away');
      const quiet = client.addRemote('quiet');
      client.addRemote('gone');
      call.setAudibleUsers(['away', 'quiet', 'gone']);
      await settle();
      expect([...mixer.playing.keys()].sort()).toEqual(['away', 'gone', 'quiet']);

      call.setAudibleUsers(['quiet', 'gone']);
      await settle();
      quiet.hasAudio = false;
      client.emit('user-unpublished', quiet, 'audio');
      client.removeRemote('gone');
      await settle();
      expect([...mixer.playing.keys()]).toEqual([]);
    });

    it('stops every voice when this player leaves the call', async () => {
      const { client, mixer, call } = mixedCall();
      await call.join(TOKEN);
      client.addRemote('p');
      call.setAudibleUsers(['p']);
      await settle();
      await call.leave();
      expect(mixer.playing.size).toBe(0);
    });

    it('without a mixer, plays the voice and sets only its volume', async () => {
      const { sdk, client } = fakeSdk();
      const call = newCall(sdk);
      await call.join(TOKEN);
      const user = client.addRemote('p');
      call.setAudibleUsers(['p']);
      await settle();
      expect(user.audioTrack?.playing).toBe(true);
      call.setSpatialMix('p', { volume: 0.25, pan: 0.8 });
      expect(user.audioTrack?.volume).toBe(25);
    });
  });

  describe('leaving and state', () => {
    it('leaves the channel and turns the devices off', async () => {
      const { sdk, client, microphone, camera } = fakeSdk();
      const call = newCall(sdk);
      await call.join(TOKEN);
      await settle();
      await call.leave();
      expect(client.leave).toHaveBeenCalled();
      expect(microphone.closed && camera.closed).toBe(true);
      expect(call.snapshot.state).toBe('disconnected');
      expect(client.listenerCount('user-published')).toBe(0);
    });

    it('follows the SDK while it reconnects', async () => {
      const { sdk, client } = fakeSdk();
      const call = newCall(sdk);
      await call.join(TOKEN);
      client.emit('connection-state-change', 'RECONNECTING', 'CONNECTED');
      expect(call.snapshot.state).toBe('connecting');
      client.emit('connection-state-change', 'CONNECTED', 'RECONNECTING');
      expect(call.snapshot.state).toBe('connected');
    });

    it('announces every change with a new snapshot', async () => {
      const { sdk } = fakeSdk();
      const call = newCall(sdk);
      const before = call.snapshot;
      const onChange = jest.fn();
      call.on('callChanged', onChange);
      await call.setMicEnabled(false);
      expect(onChange).toHaveBeenCalled();
      expect(call.snapshot).not.toBe(before);
      expect(call.snapshot.isMicEnabled).toBe(false);
    });
  });
});
