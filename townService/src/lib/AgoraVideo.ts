/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 */
import dotenv from 'dotenv';
// agora-token is CommonJS: under Node's ESM loader only its default export is visible
import agoraToken from 'agora-token';
import { logError } from '../Utils';
import IVideoClient from './IVideoClient';

dotenv.config();

/**
 * How long a token lets a player stay in the call, in seconds. Agora drops a client whose token
 * has expired, and there is no renewal path yet, so this covers a long play session (4 hours;
 * Agora allows at most 24).
 */
export const TOKEN_LIFETIME_SEC = 4 * 60 * 60;

/** What a client receives when no Agora App ID is configured: the client then skips video. */
export const MISSING_TOKEN_NAME = 'missing';

/**
 * Everything a browser needs to join a town's Agora channel. It travels to the client as JSON
 * inside the existing `providerVideoToken` string, so the shared socket types do not change.
 */
export interface AgoraConnectionInfo {
  /** The Agora project to join (an App ID is public; only the App Certificate is secret) */
  appId: string;
  /** The channel for the town: every town has its own channel, named by its town ID */
  channel: string;
  /** The player's ID, used as the Agora user account so a remote user maps back to a player */
  uid: string;
  /** A signed token for exactly this channel and uid, or null when no certificate is set */
  token: string | null;
}

/**
 * The video service for Covey.Town, backed by Agora (it replaced Twilio Video in Nov 2026).
 * Configured by `AGORA_APP_ID` and `AGORA_APP_CERTIFICATE` in the townService `.env` file.
 */
export default class AgoraVideo implements IVideoClient {
  private static _instance: AgoraVideo;

  private readonly _appId: string;

  private readonly _appCertificate: string;

  /**
   * @param appId the Agora project's App ID, or '' when it is not configured
   * @param appCertificate the project's App Certificate, or '' for a project in testing mode
   */
  constructor(appId: string, appCertificate: string) {
    this._appId = appId;
    this._appCertificate = appCertificate;
  }

  /**
   * The one instance, configured from the environment the first time it is asked for.
   */
  public static getInstance(): AgoraVideo {
    if (!AgoraVideo._instance) {
      AgoraVideo._instance = new AgoraVideo(
        process.env.AGORA_APP_ID || '',
        process.env.AGORA_APP_CERTIFICATE || '',
      );
    }
    return AgoraVideo._instance;
  }

  /**
   * Connection info for one player in one town, as a JSON string (see AgoraConnectionInfo).
   * With a certificate the token is bound to this channel and this player, so a client cannot
   * reuse it to join another town or to appear as another player.
   *
   * @param coveyTownID the town, which is also the channel name
   * @param clientIdentity the player's ID, which becomes the Agora user account
   */
  async getTokenForTown(coveyTownID: string, clientIdentity: string): Promise<string> {
    if (!this._appId) {
      logError(
        'Agora App ID missing. Video chat will be disabled. Set AGORA_APP_ID (and ' +
          'AGORA_APP_CERTIFICATE) in the townService .env file as described in the README',
      );
      return MISSING_TOKEN_NAME;
    }
    const token = this._appCertificate
      ? agoraToken.RtcTokenBuilder.buildTokenWithUserAccount(
          this._appId,
          this._appCertificate,
          coveyTownID,
          clientIdentity,
          agoraToken.RtcRole.PUBLISHER,
          TOKEN_LIFETIME_SEC,
          TOKEN_LIFETIME_SEC,
        )
      : null;
    const info: AgoraConnectionInfo = {
      appId: this._appId,
      channel: coveyTownID,
      uid: clientIdentity,
      token,
    };
    return JSON.stringify(info);
  }
}
