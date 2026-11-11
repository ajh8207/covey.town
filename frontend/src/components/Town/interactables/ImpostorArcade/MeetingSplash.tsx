// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { Box, Image, Portal, Text } from '@chakra-ui/react';
import React, { useEffect, useRef, useState } from 'react';
import ImpostorSessionController, {
  useImpostorPhase,
} from '../../../../classes/interactable/ImpostorSessionController';
import { KIT_DISPLAY_FONT } from '../../../../classes/impostor/hud/KitStyle';
import {
  kitColours,
  KIT_EXTRUDE,
  kitFadeIn,
  kitRiseIn,
  kitScreens,
  kitStampIn,
  kitMotion,
} from './GraveyardKit';

/** How long the splash covers the screen when a meeting starts, in milliseconds. */
export const MEETING_SPLASH_MS = 2200;

/** Above Chakra's modals (1400), so the splash plays over the meeting tablet as it opens. */
const SPLASH_LAYER = 1500;

type SplashKind = 'EMERGENCY' | 'BODY';

const splashArt = {
  EMERGENCY: {
    rays: kitScreens.emergencyRays,
    art: kitScreens.emergencyArt,
    title: 'EMERGENCY MEETING',
  },
  BODY: {
    rays: kitScreens.bodyRays,
    art: kitScreens.bodyArt,
    title: 'DEAD BODY REPORTED',
  },
};

export interface MeetingSplashProps {
  controller: ImpostorSessionController;
}

/**
 * MeetingSplash is the full-screen burst that announces a meeting, before the tablet is seen.
 *
 * The server does not say why a meeting started, so the splash goes by what it can see: a meeting
 * that starts while a body is on the floor is treated as a report.
 */
export default function MeetingSplash({ controller }: MeetingSplashProps): JSX.Element | null {
  const phase = useImpostorPhase(controller);
  const [kind, setKind] = useState<SplashKind | undefined>(undefined);
  const previousPhase = useRef(phase);
  const bodySeen = useRef(controller.bodies.length > 0);

  useEffect(() => {
    const onBodiesChanged = (bodies: ReadonlyArray<unknown>) => {
      // The bodies are cleared in the same update that starts the meeting, so remember them.
      if (bodies.length > 0) {
        bodySeen.current = true;
      }
    };
    controller.addListener('bodiesChanged', onBodiesChanged);
    return () => {
      controller.removeListener('bodiesChanged', onBodiesChanged);
    };
  }, [controller]);

  useEffect(() => {
    const started =
      previousPhase.current === undefined && phase !== undefined && phase !== 'RESULTS';
    previousPhase.current = phase;
    if (started) {
      setKind(bodySeen.current ? 'BODY' : 'EMERGENCY');
      bodySeen.current = false;
    }
  }, [phase]);

  useEffect(() => {
    if (kind === undefined) {
      return undefined;
    }
    const timer = setTimeout(() => setKind(undefined), MEETING_SPLASH_MS);
    return () => clearTimeout(timer);
  }, [kind]);

  if (kind === undefined) {
    return null;
  }

  const art = splashArt[kind];
  return (
    <Portal>
      <Box
        position='fixed'
        inset={0}
        zIndex={SPLASH_LAYER}
        overflow='hidden'
        bg={kitColours.night}
        sx={kitMotion(`${kitFadeIn} 120ms ease-out both`)}
        data-testid='meeting-splash'>
        <Image
          src={art.rays}
          alt=''
          position='absolute'
          inset={0}
          w='100%'
          h='100%'
          objectFit='cover'
        />
        <Image
          src={art.art}
          alt=''
          position='absolute'
          inset={0}
          w='100%'
          h='100%'
          objectFit='cover'
          sx={kitMotion(`${kitRiseIn} 360ms 80ms ease-out both`)}
        />
        <Text
          position='absolute'
          left='3vw'
          top='50%'
          w='46vw'
          mt='-1.1em'
          textAlign='center'
          fontFamily={KIT_DISPLAY_FONT}
          fontSize='clamp(34px, 6.4vw, 104px)'
          lineHeight={1.05}
          color={kitColours.cream}
          textShadow={KIT_EXTRUDE}
          sx={kitMotion(`${kitStampIn} 380ms 120ms cubic-bezier(0.2, 1.4, 0.4, 1) both`)}>
          {art.title}
        </Text>
      </Box>
    </Portal>
  );
}
