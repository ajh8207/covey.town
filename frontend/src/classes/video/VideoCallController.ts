/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 *
 * The town's video call on Agora (it replaced Twilio Video in Nov 2026). Only this class talks
 * to the Agora SDK, which it receives from outside so tests can hand it a fake.
 */
import EventEmitter from 'events';
import TypedEmitter from 'typed-emitter';
import type {
  ConnectionState,
  IAgoraRTC,
  IAgoraRTCClient,
  IAgoraRTCRemoteUser,
  ICameraVideoTrack,
  ILocalTrack,
  IMicrophoneAudioTrack,
  IRemoteAudioTrack,
  IRemoteVideoTrack,
} from 'agora-rtc-sdk-ng';
import type { AudioMixer } from './SpatialAudioMixer';
import { centredMix, SpatialMix } from './SpatialMix';
import { videoConnectionInfoFrom } from './VideoConnectionInfo';

/** The parts of the Agora SDK the call uses */
export type VideoSdk = Pick<
  IAgoraRTC,
  'createClient' | 'createMicrophoneAudioTrack' | 'createCameraVideoTrack'
>;

/**
 * Where the call is:
 * - idle: not joined yet (the pre-join screen may already show the camera)
 * - connecting: joining, or reconnecting after the network dropped
 * - connected: in the town's channel
 * - unavailable: the server has no video configured, so the town runs without video
 * - disconnected: left the call, or joining failed
 */
export type VideoCallState = 'idle' | 'connecting' | 'connected' | 'unavailable' | 'disconnected';

/** A remote player this client receives, with the video track when they share their camera */
export interface RemoteVideoUser {
  /** The player's ID (their Agora user account) */
  id: string;
  /** Their camera, when they publish it and this client is receiving it */
  videoTrack?: IRemoteVideoTrack;
  /** Whether this client is receiving (and playing) their microphone */
  isHeard: boolean;
}

/** Everything the video UI shows, as one value that changes identity on every change */
export interface VideoCallSnapshot {
  /** Where the call is */
  state: VideoCallState;
  /** Whether this player wants their microphone on */
  isMicEnabled: boolean;
  /** Whether this player wants their camera on */
  isCameraEnabled: boolean;
  /** The local camera, for the self view; undefined when there is no camera */
  localVideoTrack?: ICameraVideoTrack;
  /** Whether a microphone could be opened */
  hasMicrophone: boolean;
  /** Whether a camera could be opened */
  hasCamera: boolean;
  /** Why the camera or microphone could not be opened, if one could not */
  mediaError?: Error;
  /** The remote players this client receives: only the ones it was told it may hear */
  remoteUsers: ReadonlyArray<RemoteVideoUser>;
}

/** The events a VideoCallController emits */
export type VideoCallEvents = {
  /** Something in the snapshot changed */
  callChanged: (snapshot: VideoCallSnapshot) => void;
  /** A call operation failed in the background (a subscription, say) */
  callError: (error: Error) => void;
};

/** The two kinds of media a player can publish */
type MediaKind = 'audio' | 'video';

const MEDIA_KINDS: ReadonlyArray<MediaKind> = ['audio', 'video'];

/** What the controller remembers between visits: whether mic and camera start on */
export interface VideoPreferences {
  /** Whether the microphone should be on */
  micEnabled: boolean;
  /** Whether the camera should be on */
  cameraEnabled: boolean;
}

/** An event emitter typed with the call's events */
const callEventEmitter = EventEmitter as new () => TypedEmitter<VideoCallEvents>;

/**
 * One player's side of a town's Agora call.
 *
 * Who can be heard is decided outside (TownController.nearbyPlayers, which applies Nick's audio
 * policy for ghosts and meetings): setAudibleUsers lists those players, and this class receives
 * audio from them only (video from the few closest of them), subscribing and unsubscribing as
 * the lists change. Everyone else in the channel is not received at all. setSpatialMix sets how
 * loud each voice is and which side it comes from.
 */
export default class VideoCallController extends callEventEmitter {
  private readonly _sdk: VideoSdk;

  /** Plays voices with a volume and side each; without one, Agora plays them at a volume */
  private readonly _mixer?: AudioMixer;

  /** The latest volume and side of each player's voice */
  private _mixes = new Map<string, SpatialMix>();

  /** The players whose camera this client receives, by ID */
  private _videoIDs: ReadonlySet<string> = new Set();

  private _state: VideoCallState = 'idle';

  private _client?: IAgoraRTCClient;

  private _microphone?: IMicrophoneAudioTrack;

  private _camera?: ICameraVideoTrack;

  private _isMicEnabled: boolean;

  private _isCameraEnabled: boolean;

  private _mediaError?: Error;

  private _localTracksReady?: Promise<void>;

  /** Goes up on every leave, so devices that finish opening after it are closed at once */
  private _devicesGeneration = 0;

  /** The end of the chain of publishes, so the same track is never published twice at once */
  private _publishing: Promise<void> = Promise.resolve();

  /** The players this client may hear and see, by ID */
  private _audibleIDs: ReadonlySet<string> = new Set();

  /** The media this client receives from each remote player */
  private _received = new Map<string, Set<MediaKind>>();

  /** Per remote player, the end of the chain of subscription changes, so they never overlap */
  private _pendingChanges = new Map<string, Promise<void>>();

  private _snapshot: VideoCallSnapshot;

  /**
   * @param sdk the Agora SDK (or a fake in tests)
   * @param preferences whether the microphone and camera start on
   * @param mixer plays voices from the side their player stands on (Web Audio); without it,
   *   voices are centred and only their volume changes
   */
  constructor(sdk: VideoSdk, preferences: VideoPreferences, mixer?: AudioMixer) {
    super();
    this._sdk = sdk;
    this._mixer = mixer;
    this._isMicEnabled = preferences.micEnabled;
    this._isCameraEnabled = preferences.cameraEnabled;
    this._snapshot = this._buildSnapshot();
  }

  /** The current state of the call, for the UI */
  get snapshot(): VideoCallSnapshot {
    return this._snapshot;
  }

  /**
   * Opens the camera and the microphone (once; later calls wait for the same work). A device
   * that cannot be opened is recorded in mediaError and the other one still works.
   */
  public prepareLocalTracks(): Promise<void> {
    if (!this._localTracksReady) {
      this._localTracksReady = this._openLocalTracks();
    }
    return this._localTracksReady;
  }

  /**
   * Joins the town's channel, then publishes the devices that are on as soon as they are open.
   * It does not wait for the devices: a player who has not answered the browser's camera prompt
   * still gets into the town. Does nothing but mark the call unavailable when the server sent no
   * usable connection info (video not configured).
   *
   * @param providerVideoToken the token from the town's initialize message
   * @throws the SDK's error when joining fails; the call is then disconnected
   */
  public async join(providerVideoToken: string | undefined): Promise<void> {
    const info = videoConnectionInfoFrom(providerVideoToken);
    if (!info) {
      this._setState('unavailable');
      return;
    }
    if (this._client) {
      return;
    }
    this._setState('connecting');
    const client = this._sdk.createClient({ mode: 'rtc', codec: 'vp8' });
    this._client = client;
    this._listenTo(client);
    try {
      await client.join(info.appId, info.channel, info.token, info.uid);
    } catch (error) {
      this._dropClient(client);
      this._setState('disconnected');
      throw error;
    }
    if (this._client !== client) {
      // left while joining
      return;
    }
    this._setState('connected');
    client.remoteUsers.forEach(user => this._queueChange(String(user.uid)));
    this.prepareLocalTracks()
      .then(() => this._publish(this._enabledLocalTracks()))
      .catch(error => this.emit('callError', error as Error));
  }

  /**
   * Leaves the channel and turns the camera and microphone off. A later join starts afresh.
   */
  public async leave(): Promise<void> {
    const client = this._client;
    this._dropClient(client);
    this._devicesGeneration += 1;
    this._microphone?.close();
    this._camera?.close();
    this._microphone = undefined;
    this._camera = undefined;
    this._localTracksReady = undefined;
    if (this._state !== 'unavailable') {
      this._setState('disconnected');
    } else {
      this._changed();
    }
    if (client) {
      await client.leave();
    }
  }

  /**
   * Turns the microphone on or off. Turning it on publishes it when the call is connected.
   *
   * @param enabled whether the microphone should be on
   */
  public async setMicEnabled(enabled: boolean): Promise<void> {
    this._isMicEnabled = enabled;
    this._changed();
    await this.prepareLocalTracks();
    await this._applyEnabled(this._microphone, enabled);
  }

  /**
   * Turns the camera on or off. Turning it on publishes it when the call is connected.
   *
   * @param enabled whether the camera should be on
   */
  public async setCameraEnabled(enabled: boolean): Promise<void> {
    this._isCameraEnabled = enabled;
    this._changed();
    await this.prepareLocalTracks();
    await this._applyEnabled(this._camera, enabled);
  }

  /**
   * Sets who this player may hear and see. The call receives media from these players only and
   * stops receiving from anyone who drops off the lists.
   *
   * @param playerIDs the players in range (TownController.nearbyPlayers), heard
   * @param videoIDs those of them whose camera is also received; all of them when left out
   */
  public setAudibleUsers(
    playerIDs: ReadonlyArray<string>,
    videoIDs: ReadonlyArray<string> = playerIDs,
  ): void {
    const previous = this._audibleIDs;
    this._audibleIDs = new Set(playerIDs);
    this._videoIDs = new Set(videoIDs.filter(id => this._audibleIDs.has(id)));
    const affected = new Set([...previous, ...this._audibleIDs, ...this._received.keys()]);
    affected.forEach(id => this._queueChange(id));
  }

  /**
   * Sets how loud a player's voice is and which side it comes from; it applies at once when
   * the voice is playing and is kept for when it starts.
   *
   * @param playerID whose voice
   * @param mix the volume and side (SpatialMix.spatialMix)
   */
  public setSpatialMix(playerID: string, mix: SpatialMix): void {
    this._mixes.set(playerID, mix);
    if (this._mixer) {
      this._mixer.setMix(playerID, mix);
    } else if (this._received.get(playerID)?.has('audio')) {
      this._remoteAudio(playerID)?.setVolume(Math.round(mix.volume * 100));
    }
  }

  private async _openLocalTracks(): Promise<void> {
    const generation = this._devicesGeneration;
    const errors: Error[] = [];
    let microphone: IMicrophoneAudioTrack | undefined;
    let camera: ICameraVideoTrack | undefined;
    try {
      microphone = await this._sdk.createMicrophoneAudioTrack();
      await microphone.setEnabled(this._isMicEnabled);
    } catch (error) {
      errors.push(error as Error);
    }
    try {
      camera = await this._sdk.createCameraVideoTrack();
      await camera.setEnabled(this._isCameraEnabled);
    } catch (error) {
      errors.push(error as Error);
    }
    if (generation !== this._devicesGeneration) {
      // the player left while the devices were opening: turn them straight off again
      microphone?.close();
      camera?.close();
      return;
    }
    this._microphone = microphone;
    this._camera = camera;
    this._mediaError = errors[0];
    this._changed();
  }

  private async _applyEnabled(track: ILocalTrack | undefined, enabled: boolean): Promise<void> {
    if (!track) {
      return;
    }
    await track.setEnabled(enabled);
    if (enabled) {
      // a track that was off at join time was never published; once published, the SDK itself
      // republishes a track that is switched back on
      await this._publish([track]);
    }
    this._changed();
  }

  private _publish(tracks: ILocalTrack[]): Promise<void> {
    const publishing = this._publishing.then(async () => {
      const client = this._client;
      if (!client || this._state !== 'connected') {
        return;
      }
      const unpublished = tracks.filter(track => !client.localTracks.includes(track));
      if (unpublished.length > 0) {
        await client.publish(unpublished);
      }
    });
    // a failed publish must not block the ones after it; the caller still sees the failure
    this._publishing = publishing.catch(() => {});
    return publishing;
  }

  private _enabledLocalTracks(): ILocalTrack[] {
    const tracks: ILocalTrack[] = [];
    if (this._microphone && this._isMicEnabled) {
      tracks.push(this._microphone);
    }
    if (this._camera && this._isCameraEnabled) {
      tracks.push(this._camera);
    }
    return tracks;
  }

  private _listenTo(client: IAgoraRTCClient): void {
    client.on('user-published', (user: IAgoraRTCRemoteUser) => {
      this._queueChange(String(user.uid));
    });
    client.on('user-unpublished', (user: IAgoraRTCRemoteUser, mediaType: string) => {
      // the SDK has already stopped that track
      this._received.get(String(user.uid))?.delete(mediaType as MediaKind);
      if (mediaType === 'audio') {
        this._mixer?.detach(String(user.uid));
      }
      this._changed();
    });
    client.on('user-left', (user: IAgoraRTCRemoteUser) => {
      this._received.delete(String(user.uid));
      this._mixer?.detach(String(user.uid));
      this._changed();
    });
    client.on('connection-state-change', (current: ConnectionState) => {
      if (this._client !== client) {
        return;
      }
      if (current === 'CONNECTED') {
        this._setState('connected');
      } else if (current === 'RECONNECTING' || current === 'CONNECTING') {
        this._setState('connecting');
      } else if (current === 'DISCONNECTED' && this._state === 'connected') {
        this._setState('disconnected');
      }
    });
  }

  private _dropClient(client: IAgoraRTCClient | undefined): void {
    if (!client || this._client !== client) {
      return;
    }
    client.removeAllListeners();
    this._client = undefined;
    this._received.forEach((_kinds, playerID) => this._mixer?.detach(playerID));
    this._received.clear();
    this._pendingChanges.clear();
  }

  private _queueChange(playerID: string): void {
    const previous = this._pendingChanges.get(playerID) ?? Promise.resolve();
    const next = previous
      .then(() => this._matchSubscriptions(playerID))
      .catch(error => {
        this.emit('callError', error as Error);
      });
    this._pendingChanges.set(playerID, next);
  }

  /** Subscribes to or unsubscribes from one remote player so it matches the audible list */
  private async _matchSubscriptions(playerID: string): Promise<void> {
    const client = this._client;
    if (!client || this._state === 'disconnected') {
      return;
    }
    const user = client.remoteUsers.find(remote => String(remote.uid) === playerID);
    const received = this._received.get(playerID) ?? new Set<MediaKind>();
    this._received.set(playerID, received);
    for (const kind of MEDIA_KINDS) {
      const listed = kind === 'audio' ? this._audibleIDs : this._videoIDs;
      const wanted = user !== undefined && listed.has(playerID);
      const published = user !== undefined && (kind === 'audio' ? user.hasAudio : user.hasVideo);
      if (wanted && published && !received.has(kind) && user) {
        // eslint-disable-next-line no-await-in-loop
        await client.subscribe(user, kind);
        received.add(kind);
        if (kind === 'audio') {
          this._startVoice(playerID, user.audioTrack);
        }
      } else if (!(wanted && published) && received.has(kind)) {
        received.delete(kind);
        if (kind === 'audio') {
          this._mixer?.detach(playerID);
        }
        if (user && published) {
          // eslint-disable-next-line no-await-in-loop
          await client.unsubscribe(user, kind);
        }
      }
    }
    if (received.size === 0) {
      this._received.delete(playerID);
    }
    this._changed();
  }

  /** Plays a newly received voice at its latest volume and side */
  private _startVoice(playerID: string, track: IRemoteAudioTrack | undefined): void {
    if (!track) {
      return;
    }
    const mix = this._mixes.get(playerID) ?? centredMix;
    if (this._mixer) {
      this._mixer.attach(playerID, track.getMediaStreamTrack());
      this._mixer.setMix(playerID, mix);
    } else {
      track.play();
      track.setVolume(Math.round(mix.volume * 100));
    }
  }

  private _remoteAudio(playerID: string): IRemoteAudioTrack | undefined {
    return this._client?.remoteUsers.find(user => String(user.uid) === playerID)?.audioTrack;
  }

  private _setState(state: VideoCallState): void {
    if (this._state !== state) {
      this._state = state;
      this._changed();
    }
  }

  private _changed(): void {
    this._snapshot = this._buildSnapshot();
    this.emit('callChanged', this._snapshot);
  }

  private _buildSnapshot(): VideoCallSnapshot {
    const remoteUsers: RemoteVideoUser[] = [];
    this._client?.remoteUsers.forEach(user => {
      const id = String(user.uid);
      const received = this._received.get(id);
      if (received) {
        remoteUsers.push({
          id,
          videoTrack: received.has('video') ? user.videoTrack : undefined,
          isHeard: received.has('audio'),
        });
      }
    });
    return {
      state: this._state,
      isMicEnabled: this._isMicEnabled,
      isCameraEnabled: this._isCameraEnabled,
      localVideoTrack: this._camera,
      hasMicrophone: this._microphone !== undefined,
      hasCamera: this._camera !== undefined,
      mediaError: this._mediaError,
      remoteUsers,
    };
  }
}
