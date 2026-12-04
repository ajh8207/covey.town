// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// A line-up of crewmates standing on a stage, as in the genre's reveal and victory screens: this
// player in the middle and biggest, the others to either side, smaller the further out, each in
// their own suit colour with their name floating above. Used by the role reveal poster and the
// game-over screen.
import { Box, Text } from '@chakra-ui/react';
import React from 'react';
import { KIT_BODY_FONT } from '../../../../classes/impostor/hud/KitStyle';
import TownController from '../../../../classes/TownController';
import { PlayerID } from '../../../../types/CoveyTownSocket';
import CrewPortrait from './CrewPortrait';
import { lookOf } from '../../../../classes/impostor/cosmetics/CosmeticsCatalogue';
import { hatOverhang } from '../../../../classes/impostor/cosmetics/PortraitFit';
import { crewProfiles } from '../../../../classes/impostor/crew/CrewProfile';
import { crewColourCss, kitMotion, kitRiseIn } from './GraveyardKit';
import { revealLineup } from './RevealLineup';

/** How tall a crewmate with their hat may be, as a share of a bare one, before all step down. */
const ROOM_FOR_HATS = 1.05;

/** A dark outline around floating names, so they read over any painting. */
export const NAME_OUTLINE =
  '0 0 2px #1b1730, 0 2px 0 #1b1730, 2px 0 0 #1b1730, -2px 0 0 #1b1730, 0 0 10px rgba(0,0,0,0.6)';

/** One crewmate in the line-up. */
export interface CrewLineupMember {
  id: PlayerID;
  name: string;
}

/**
 * This player's ID, or undefined when there is no town (as in some tests).
 *
 * @param townController the town, if any
 * @returns the ID
 */
export function ourIDIn(townController: TownController | null | undefined): PlayerID | undefined {
  try {
    return townController?.ourPlayer.id;
  } catch {
    return undefined;
  }
}

export interface CrewLineupProps {
  /** Who stands in the line-up, in the game's order */
  crew: ReadonlyArray<CrewLineupMember>;
  /** This player, who stands in the middle if they are in the line-up */
  ourID?: PlayerID;
  /** The names' colour, as CSS */
  nameColour: string;
  /** How high the stage's floor is, as CSS */
  bottom: string;
  /** Where the middle of the line-up is, as CSS (the middle of the screen if left out) */
  centreX?: string;
  /** How tall the middle crewmate stands, in vh */
  heightVh?: number;
  /** The widest space between two places, in vh */
  maxGapVh?: number;
  /** The share of the window's width the whole line-up may take, from 0 to 1 */
  widthShare?: number;
  /** The test ID of the line-up */
  testID?: string;
}

/**
 * The line-up. The space between places shrinks with a bigger crew, so a full one still fits.
 */
export default function CrewLineup({
  crew,
  ourID,
  nameColour,
  bottom,
  centreX = '50%',
  heightVh = 40,
  maxGapVh = 17,
  widthShare = 0.92,
  testID = 'role-reveal-lineup',
}: CrewLineupProps): JSX.Element {
  const byID = new Map(crew.map(each => [each.id, each]));
  const lineup = revealLineup(
    crew.map(each => each.id),
    ourID,
  );
  const gap = `min(${maxGapVh}vh, ${((widthShare * 100) / (lineup.length + 1)).toFixed(2)}vw)`;
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  // Tall hats need room under the headline: the whole line-up steps down in size together, so
  // everyone keeps the same scale.
  const looks = new Map(lineup.map(spot => [spot.id, lookOf(crewProfiles.profileOf(spot.id))]));
  const tallest = Math.max(0, ...lineup.map(s => hatOverhang('handsOnHips', looks.get(s.id)?.hat)));
  const shrink = Math.min(1, ROOM_FOR_HATS / (1 + tallest));
  const columns = lineup.map(spot => {
    const height = heightVh * spot.scale * shrink;
    return {
      spot,
      height,
      // where the name floats: above the crewmate and above their hat
      nameAt: height * (1 + hatOverhang('handsOnHips', looks.get(spot.id)?.hat)) + 0.6,
      rise: kitMotion(`${kitRiseIn} 520ms ease-out ${120 + spot.rank * 90}ms both`),
    };
  });
  return (
    <Box
      position='absolute'
      left={0}
      right={0}
      bottom={bottom}
      h={`${heightVh + 8}vh`}
      pointerEvents='none'
      data-testid={testID}>
      {columns.map(({ spot, height, rise }) => (
        <Box
          key={spot.id}
          position='absolute'
          bottom={`${spot.rank * 1.4}vh`}
          left={`calc(${centreX} + ${spot.offset} * ${gap})`}
          transform='translateX(-50%)'
          zIndex={20 - spot.rank}>
          <Box sx={rise}>
            <CrewPortrait
              colour={crewColourCss(spot.id)}
              height={`${height.toFixed(2)}vh`}
              look={looks.get(spot.id)}
            />
          </Box>
        </Box>
      ))}
      {/* the names are a layer of their own, over all the crew: no hat or neighbour hides one */}
      {columns.map(({ spot, nameAt, rise }) => (
        <Box
          key={`name-${spot.id}`}
          position='absolute'
          bottom={`${(spot.rank * 1.4 + nameAt).toFixed(2)}vh`}
          left={`calc(${centreX} + ${spot.offset} * ${gap})`}
          transform='translateX(-50%)'
          zIndex={40 - spot.rank}>
          <Box sx={rise}>
            <Text
              fontFamily={KIT_BODY_FONT}
              fontWeight={700}
              fontSize={`calc(${(2.4 * spot.scale).toFixed(2)}vh + 6px)`}
              lineHeight={1.2}
              color={nameColour}
              textShadow={NAME_OUTLINE}
              whiteSpace='nowrap'>
              {byID.get(spot.id)?.name}
            </Text>
          </Box>
        </Box>
      ))}
    </Box>
  );
}
