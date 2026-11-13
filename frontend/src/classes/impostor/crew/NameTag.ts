// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { ImpostorRole } from '../../../types/CoveyTownSocket';

/** The colour of a name floating above a crewmate, as everyone sees most names. */
export const NAME_TAG_CREW_COLOUR = '#ffffff';

/** The colour an Impostor sees above their own name and their fellow Impostors' names. */
export const NAME_TAG_IMPOSTOR_COLOUR = '#ff4d4d';

/**
 * The colour of the name floating above a player, as one viewer sees it. A name is red only when
 * the viewer is an Impostor looking at themselves or a fellow Impostor. A Crewmate's browser is
 * never told anyone else's role, so on their screen every name is white.
 *
 * @param viewerRole the role of the player whose screen this is, or undefined outside a match
 * @param isViewerOrTeammate whether the name belongs to the viewer or one of the viewer's
 * fellow Impostors (from the viewer's private state)
 * @returns the colour, as CSS
 */
export function nameTagColour(
  viewerRole: ImpostorRole | undefined,
  isViewerOrTeammate: boolean,
): string {
  return viewerRole === 'Impostor' && isViewerOrTeammate
    ? NAME_TAG_IMPOSTOR_COLOUR
    : NAME_TAG_CREW_COLOUR;
}
