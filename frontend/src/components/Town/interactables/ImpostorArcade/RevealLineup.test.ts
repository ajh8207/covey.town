// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { revealLineup } from './RevealLineup';

describe('revealLineup', () => {
  it('Puts this player in the middle, biggest, and the others right then left', () => {
    const lineup = revealLineup(['a', 'b', 'me', 'c', 'd'], 'me');
    expect(lineup.map(spot => [spot.id, spot.offset])).toEqual([
      ['me', 0],
      ['c', 1],
      ['d', -1],
      ['a', 2],
      ['b', -2],
    ]);
    expect(lineup[0].scale).toBe(1);
  });
  it('Draws crewmates smaller the further out they stand', () => {
    const lineup = revealLineup(['me', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], 'me');
    for (let place = 1; place < lineup.length; place += 1) {
      expect(lineup[place].scale).toBeLessThan(1);
      expect(lineup[place].scale).toBeGreaterThanOrEqual(0.5);
      if (lineup[place].rank > lineup[place - 1].rank) {
        expect(lineup[place].scale).toBeLessThan(lineup[place - 1].scale);
      }
    }
  });
  it('Gives every crewmate a different place', () => {
    const lineup = revealLineup(['me', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], 'me');
    expect(new Set(lineup.map(spot => spot.offset)).size).toBe(10);
  });
  it('Puts the first crewmate in the middle when this player is not on the poster', () => {
    expect(revealLineup(['a', 'b'], 'me')[0]).toMatchObject({ id: 'a', offset: 0 });
    expect(revealLineup(['a', 'b'])[0]).toMatchObject({ id: 'a', offset: 0 });
  });
  it('Is empty with nobody', () => {
    expect(revealLineup([], 'me')).toEqual([]);
  });
});
