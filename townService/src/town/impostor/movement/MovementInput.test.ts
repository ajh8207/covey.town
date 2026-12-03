// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import sanitizedMovement from './MovementInput';

describe('sanitizedMovement', () => {
  it.each(['front', 'back', 'left', 'right'])('Accepts a well-formed move facing %s', rotation => {
    expect(sanitizedMovement({ x: 1.5, y: -2, rotation, moving: true })).toEqual({
      x: 1.5,
      y: -2,
      rotation,
      moving: true,
    });
  });
  it('Returns a new object holding only the four fields', () => {
    const raw = { x: 1, y: 2, rotation: 'left', moving: false, interactableID: 'A', extra: 'x' };
    const clean = sanitizedMovement(raw);
    expect(clean).not.toBe(raw);
    expect(Object.keys(clean ?? {}).sort()).toEqual(['moving', 'rotation', 'x', 'y']);
  });
  it.each<[string, unknown]>([
    ['null', null],
    ['undefined', undefined],
    ['a number', 7],
    ['a string', 'front'],
    ['an array', [1, 2]],
    ['an empty object', {}],
    ['x as a numeric string', { x: '1', y: 2, rotation: 'front', moving: false }],
    ['x as NaN', { x: NaN, y: 2, rotation: 'front', moving: false }],
    ['y as -Infinity', { x: 1, y: -Infinity, rotation: 'front', moving: false }],
    ['an unknown rotation', { x: 1, y: 2, rotation: 'up', moving: false }],
    ['rotation __proto__', { x: 1, y: 2, rotation: '__proto__', moving: false }],
    ['rotation as a number', { x: 1, y: 2, rotation: 0, moving: false }],
    ['moving as a number', { x: 1, y: 2, rotation: 'front', moving: 1 }],
    ['moving missing', { x: 1, y: 2, rotation: 'front' }],
  ])('Refuses %s', (_label, raw) => {
    expect(sanitizedMovement(raw)).toBeUndefined();
  });
});
