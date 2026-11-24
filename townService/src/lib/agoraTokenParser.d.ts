/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 *
 * Types for the token parser inside agora-token, which the package ships without declarations.
 * Only AgoraVideo.test.ts uses it, to check what a signed token really contains.
 */
declare module 'agora-token/src/AccessToken2' {
  /** Agora's Token007 builder and parser */
  // the package exports it by name (module.exports = { AccessToken2 }), so this must too
  // eslint-disable-next-line import/prefer-default-export
  export class AccessToken2 {
    /** The App ID the token was issued for, as bytes */
    appId: Buffer;

    /** The token's lifetime in seconds */
    expire: number;

    /** The services the token grants, in the order they were added */
    services: unknown[];

    /** Fills this object from a token string; false when the string is not a valid token */
    from_string(token: string | null): boolean;

    /** True when the token was signed with this App Certificate */
    verifySignature(appCertificate: string): boolean;
  }
}
