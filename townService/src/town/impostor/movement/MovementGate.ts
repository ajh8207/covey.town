// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { PlayerID } from '../../../types/CoveyTownSocket';

/**
 * Asked by the Town for every `playerMovement` of a player in a session's match: true means the
 * session does not let that player walk right now (for example, an Impostor inside a vent), so
 * the Town drops the move. A gate only answers; it must not send anything or change state.
 *
 * @param playerID the player whose move just arrived
 * @returns true if the move must be ignored
 */
export type MovementGate = (playerID: PlayerID) => boolean;
