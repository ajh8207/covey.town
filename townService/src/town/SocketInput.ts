// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Checks for socket payloads the Town receives from browsers (G19 security pass). A browser can
// send anything in place of an event's argument: null, a number, an array, an object with the
// wrong field types or extra fields. Reading a field of null inside a socket listener used to
// throw out of the listener and stop the whole server. These checks are pure: no sockets, no
// state. Movement has its own check, in impostor/movement/MovementInput.ts.
import {
  ChatMessage,
  InteractableCommand,
  InteractableCommandBase,
  ViewingArea as ViewingAreaModel,
} from '../types/CoveyTownSocket';

/** @returns the payload's fields if it is a plain object (not null, not an array) */
function fieldsOf(raw: unknown): Record<string, unknown> | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return undefined;
  }
  return raw as Record<string, unknown>;
}

/**
 * Checks a `chatMessage` payload and rebuilds it with the author the server knows.
 *
 * The author is the user name the sender joined with, never the one the browser wrote, so a
 * player cannot post as someone else (finding 6). It is the user name, not the player ID, because
 * the chat window marks a message as the reader's own by comparing the author with their user name.
 *
 * @param raw the payload as received
 * @param authorName the user name of the player whose socket sent it
 * @returns a NEW message with only the known fields, or undefined if `body` or `sid` is not a
 * string, `interactableID` is neither a string nor absent, or `dateCreated` is neither a string
 * (as it arrives over the wire) nor a Date
 */
export function sanitizedChatMessage(raw: unknown, authorName: string): ChatMessage | undefined {
  const fields = fieldsOf(raw);
  if (!fields) {
    return undefined;
  }
  const { sid, body, dateCreated, interactableID } = fields;
  if (
    typeof sid !== 'string' ||
    typeof body !== 'string' ||
    !(typeof dateCreated === 'string' || dateCreated instanceof Date) ||
    !(interactableID === undefined || typeof interactableID === 'string')
  ) {
    return undefined;
  }
  const message: ChatMessage = {
    author: authorName,
    sid,
    body,
    // Kept as sent: the browser turns it back into a Date when it shows the message
    dateCreated: dateCreated as Date,
  };
  if (interactableID !== undefined) {
    message.interactableID = interactableID;
  }
  return message;
}

/**
 * @param raw an `interactableCommand` payload as received
 * @returns true if it is an object whose `interactableID` and `type` are strings, the fields the
 * Town reads before it hands the command to the area (the area checks the rest)
 */
export function isWellFormedCommand(
  raw: unknown,
): raw is InteractableCommand & InteractableCommandBase {
  const fields = fieldsOf(raw);
  return (
    fields !== undefined &&
    typeof fields.interactableID === 'string' &&
    typeof fields.type === 'string'
  );
}

/**
 * Checks an `interactableUpdate` payload, which a browser sends to change a viewing area's video.
 *
 * @param raw the payload as received
 * @returns a NEW viewing area model with only the viewing area fields, or undefined if `id` is
 * not a string, `isPlaying` is not a boolean, `elapsedTimeSec` is not a finite number, `video` is
 * neither a string nor absent, or `occupants` is not a list of strings
 */
export function sanitizedViewingAreaUpdate(raw: unknown): ViewingAreaModel | undefined {
  const fields = fieldsOf(raw);
  if (!fields) {
    return undefined;
  }
  const { id, isPlaying, elapsedTimeSec, video, occupants } = fields;
  if (
    typeof id !== 'string' ||
    typeof isPlaying !== 'boolean' ||
    typeof elapsedTimeSec !== 'number' ||
    !Number.isFinite(elapsedTimeSec) ||
    !(video === undefined || typeof video === 'string') ||
    !Array.isArray(occupants) ||
    !occupants.every(eachOccupant => typeof eachOccupant === 'string')
  ) {
    return undefined;
  }
  return { id, type: 'ViewingArea', occupants: [...occupants], isPlaying, elapsedTimeSec, video };
}
