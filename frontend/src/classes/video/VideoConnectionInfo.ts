/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 */

/**
 * What the townService puts inside `providerVideoToken` (townService `AgoraVideo`): the Agora
 * project, the town's channel, this player's user account, and a token signed for both.
 */
export interface VideoConnectionInfo {
  /** The Agora project's App ID (public; the App Certificate stays on the server) */
  appId: string;
  /** The town's channel; it is the town ID */
  channel: string;
  /** This player's ID, which is also their Agora user account */
  uid: string;
  /** A token for this channel and uid, or null when the project runs without a certificate */
  token: string | null;
}

/**
 * The connection info inside a provider video token, or undefined when the server has no video
 * configured (it sends the word 'missing') or the token is not something this client understands.
 *
 * @param providerVideoToken the token from the town's initialize message
 */
export function videoConnectionInfoFrom(
  providerVideoToken: string | undefined,
): VideoConnectionInfo | undefined {
  if (!providerVideoToken) {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(providerVideoToken);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return undefined;
  }
  const { appId, channel, uid, token } = parsed as Record<string, unknown>;
  const isText = (value: unknown) => typeof value === 'string' && value.length > 0;
  if (!isText(appId) || !isText(channel) || !isText(uid)) {
    return undefined;
  }
  if (token !== null && !isText(token)) {
    return undefined;
  }
  return {
    appId: appId as string,
    channel: channel as string,
    uid: uid as string,
    token: token as string | null,
  };
}
