// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.

/**
 * Dev only. The town scene normally ignores `forceMove`, because only the ship scene (Arthur's)
 * will handle it. With NEXT_PUBLIC_DEV_FORCEMOVE=true the town scene moves our sprite and
 * acknowledges, so `GET /dev/forcemove` on a server started with DEV_FORCEMOVE_ROUTES=true can
 * be seen in a browser tab before the ship scene is wired. Off by default.
 *
 * @param flag the value of the NEXT_PUBLIC_DEV_FORCEMOVE environment variable, if any
 * @returns true if the town scene should handle `forceMove`
 */
export function devForceMoveEnabled(flag: string | undefined): boolean {
  return flag?.trim().toLowerCase() === 'true';
}
