// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { NAME_TAG_CREW_COLOUR, NAME_TAG_IMPOSTOR_COLOUR, nameTagColour } from './NameTag';

describe('nameTagColour', () => {
  it('shows an Impostor their own name and their teammates in red', () => {
    expect(nameTagColour('Impostor', true)).toBe(NAME_TAG_IMPOSTOR_COLOUR);
  });

  it('shows an Impostor every other name in white', () => {
    expect(nameTagColour('Impostor', false)).toBe(NAME_TAG_CREW_COLOUR);
  });

  it('shows a Crewmate every name in white, whoever it belongs to', () => {
    expect(nameTagColour('Crewmate', true)).toBe(NAME_TAG_CREW_COLOUR);
    expect(nameTagColour('Crewmate', false)).toBe(NAME_TAG_CREW_COLOUR);
  });

  it('shows every name in white outside a match', () => {
    expect(nameTagColour(undefined, true)).toBe(NAME_TAG_CREW_COLOUR);
  });
});
