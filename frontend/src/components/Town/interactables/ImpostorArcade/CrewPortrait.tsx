// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { Box, Image } from '@chakra-ui/react';
import React from 'react';
import { kitArt, kitPose } from './GraveyardKit';

/** The art kit poses a crewmate can be drawn in, each with the mask of its suit. */
export type CrewPose = 'handsOnHips' | 'tumble' | 'shrug';

/** Each pose's painting, the mask of its suit (the part that takes the colour), and its shape. */
const crewPoses: Readonly<Record<CrewPose, { art: string; suit: string; aspect: string }>> = {
  handsOnHips: {
    art: kitPose('reveal_hands_on_hips'),
    suit: kitArt('poses/reveal_hands_on_hips_suit.png'),
    aspect: '452 / 720',
  },
  tumble: {
    art: kitPose('eject_tumble'),
    suit: kitArt('poses/eject_tumble_suit.png'),
    aspect: '720 / 701',
  },
  shrug: {
    art: kitPose('meeting_shrug'),
    suit: kitArt('poses/meeting_shrug_suit.png'),
    aspect: '653 / 720',
  },
};

export interface CrewPortraitProps {
  /** The suit colour, as CSS. */
  colour: string;
  /** How tall to draw the crewmate, as a CSS length. */
  height: string;
  /** True for an empty seat: only the outline of a crewmate is drawn. */
  isEmpty?: boolean;
  /** The pose; hands on hips if left out. */
  pose?: CrewPose;
}

/**
 * CrewPortrait draws one crewmate from the art kit in any suit colour. The colour is laid over the
 * suit only, multiplied in, so the ink lines, the helmet and the badge keep their own colours.
 * The lobby line-up, the role reveal, the meeting tablet and the eject all use it.
 */
export default function CrewPortrait({
  colour,
  height,
  isEmpty,
  pose = 'handsOnHips',
}: CrewPortraitProps): JSX.Element {
  const { art, suit, aspect } = crewPoses[pose];
  return (
    <Box
      position='relative'
      flex='none'
      h={height}
      sx={{ aspectRatio: aspect, isolation: 'isolate' }}>
      <Image
        src={art}
        alt=''
        w='100%'
        h='100%'
        draggable={false}
        opacity={isEmpty ? 0.22 : 1}
        filter={isEmpty ? 'brightness(0)' : undefined}
      />
      {!isEmpty && (
        <Box
          position='absolute'
          inset={0}
          bg={colour}
          transition='background-color 220ms ease'
          sx={{
            mixBlendMode: 'multiply',
            maskImage: `url(${suit})`,
            maskSize: '100% 100%',
            WebkitMaskImage: `url(${suit})`,
            WebkitMaskSize: '100% 100%',
          }}
        />
      )}
    </Box>
  );
}
