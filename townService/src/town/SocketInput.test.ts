// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  isWellFormedCommand,
  sanitizedChatMessage,
  sanitizedViewingAreaUpdate,
} from './SocketInput';

const GARBAGE: ReadonlyArray<[string, unknown]> = [
  ['null', null],
  ['undefined', undefined],
  ['a number', 1],
  ['a string', 'x'],
  ['an array', []],
  ['an empty object', {}],
];

describe('SocketInput', () => {
  describe('sanitizedChatMessage', () => {
    const date = new Date(1000);
    it('Keeps the known fields and sets the author to the given user name', () => {
      const raw = { author: 'someone else', sid: 's', body: 'hi', dateCreated: date, extra: 1 };
      expect(sanitizedChatMessage(raw, 'kush')).toEqual({
        author: 'kush',
        sid: 's',
        body: 'hi',
        dateCreated: date,
      });
    });
    it('Keeps a string date (as it arrives over the wire) and an interactableID', () => {
      const raw = { sid: 's', body: 'hi', dateCreated: '2026-12-02', interactableID: 'A' };
      expect(sanitizedChatMessage(raw, 'kush')).toEqual({ author: 'kush', ...raw });
    });
    it.each<[string, unknown]>([
      ...GARBAGE,
      ['a body that is an object', { sid: 's', body: {}, dateCreated: date }],
      ['a missing sid', { body: 'hi', dateCreated: date }],
      ['a date that is a number', { sid: 's', body: 'hi', dateCreated: 5 }],
      [
        'an interactableID that is a number',
        { sid: 's', body: 'hi', dateCreated: date, interactableID: 3 },
      ],
    ])('Refuses %s', (_label, raw) => {
      expect(sanitizedChatMessage(raw, 'kush')).toBeUndefined();
    });
  });

  describe('isWellFormedCommand', () => {
    it('Accepts an object with a string interactableID and type', () => {
      expect(isWellFormedCommand({ interactableID: 'A', type: 'JoinGame', commandID: 'c' })).toBe(
        true,
      );
    });
    it.each<[string, unknown]>([
      ...GARBAGE,
      ['a number interactableID', { interactableID: 1, type: 'JoinGame' }],
      ['a missing type', { interactableID: 'A' }],
    ])('Refuses %s', (_label, raw) => {
      expect(isWellFormedCommand(raw)).toBe(false);
    });
  });

  describe('sanitizedViewingAreaUpdate', () => {
    const update = {
      id: 'V',
      type: 'ViewingArea',
      occupants: ['p1'],
      isPlaying: true,
      elapsedTimeSec: 2,
      video: 'v',
    };
    it('Copies exactly the viewing area fields', () => {
      const clean = sanitizedViewingAreaUpdate({ ...update, extra: 'x' });
      expect(clean).toEqual(update);
      expect(clean?.occupants).not.toBe(update.occupants);
    });
    it.each<[string, unknown]>([
      ...GARBAGE,
      ['isPlaying as a string', { ...update, isPlaying: 'yes' }],
      ['elapsedTimeSec as NaN', { ...update, elapsedTimeSec: NaN }],
      ['video as a number', { ...update, video: 3 }],
      ['occupants holding a number', { ...update, occupants: [1] }],
      ['a number id', { ...update, id: 4 }],
    ])('Refuses %s', (_label, raw) => {
      expect(sanitizedViewingAreaUpdate(raw)).toBeUndefined();
    });
  });
});
