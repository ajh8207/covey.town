// AI assistance: rewritten with Claude Code, prompted by Kush, to wear the game's art kit: the
// title painting behind a CRT panel, like the ship's lobby. See the PR discussion.
import { Box } from '@chakra-ui/react';
import React from 'react';
import {
  kitColours,
  kitPanelProps,
  kitScreens,
} from '../../../../Town/interactables/ImpostorArcade/GraveyardKit';

interface IntroContainerProps {
  children: React.ReactNode;
}

/** Darkens the painting a little so the panel's edge stands out */
const SHADE = 'linear-gradient(rgba(16, 19, 38, 0.35), rgba(16, 19, 38, 0.6))';

/**
 * The frame of the first screen: the game's title painting fills the window and the content sits
 * on a CRT panel in front of it. The page scrolls; the painting stays put.
 */
const IntroContainer = (props: IntroContainerProps) => (
  <Box
    minH='100vh'
    py={{ base: 4, md: 10 }}
    px={4}
    bgColor={kitColours.night}
    bgImage={`${SHADE}, url(${kitScreens.title})`}
    bgSize='cover'
    bgPosition='center'
    bgAttachment='fixed'>
    <Box maxW='860px' mx='auto' {...kitPanelProps('lg')} px={{ base: 2, md: 6 }} py={4}>
      {props.children}
    </Box>
  </Box>
);

export default IntroContainer;
