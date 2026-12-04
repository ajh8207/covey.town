import {
  Badge,
  Box,
  Heading,
  HStack,
  Image,
  Modal,
  ModalBody,
  ModalContent,
  ModalOverlay,
  Text,
  VStack,
} from '@chakra-ui/react';
import React, { useEffect, useState } from 'react';
import ImpostorSessionController, {
  useImpostorPhase,
} from '../../../../classes/interactable/ImpostorSessionController';
import PlayerController from '../../../../classes/PlayerController';
import useTownController from '../../../../hooks/useTownController';
import { crewProfiles } from '../../../../classes/impostor/crew/CrewProfile';
import { KIT_DISPLAY_FONT } from '../../../../classes/impostor/hud/KitStyle';
import { GameStatus } from '../../../../types/CoveyTownSocket';
import CrewPortrait from './CrewPortrait';
import { lookOf } from '../../../../classes/impostor/cosmetics/CosmeticsCatalogue';
import {
  crewColourCss,
  kitColours,
  KIT_EXTRUDE,
  kitRiseIn,
  kitScreens,
  kitTumble,
  kitChipProps,
  kitMotion,
  kitPose,
  kitScreenProps,
} from './GraveyardKit';

export interface EjectRevealProps {
  controller: ImpostorSessionController;
}

/**
 * EjectReveal is shown to everyone during the RESULTS phase of an emergency meeting.
 *
 * Responsibilities:
 * - Announces who was ejected, or that no one was because the vote was skipped or tied.
 * - Displays how many votes each player and Skip received.
 */
export default function EjectReveal({ controller }: EjectRevealProps): JSX.Element {
  const townController = useTownController();
  const phase = useImpostorPhase(controller);
  const [status, setStatus] = useState<GameStatus | undefined>(controller.status);
  const [ejected, setEjected] = useState<PlayerController | 'SKIP' | 'TIE' | undefined>(
    controller.ejectedPlayer,
  );

  const isOpen = status !== 'OVER' && phase === 'RESULTS';

  useEffect(() => {
    const onEjected = (newEjected: PlayerController | 'SKIP' | 'TIE' | undefined) => {
      setEjected(newEjected);
    };
    const onGameUpdated = () => {
      setStatus(controller.status);
      setEjected(controller.ejectedPlayer);
    };
    const onGameEnd = () => {
      setStatus('OVER');
    };
    controller.addListener('ejectedPlayerChanged', onEjected);
    controller.addListener('gameUpdated', onGameUpdated);
    controller.addListener('gameEnd', onGameEnd);
    return () => {
      controller.removeListener('ejectedPlayerChanged', onEjected);
      controller.removeListener('gameUpdated', onGameUpdated);
      controller.removeListener('gameEnd', onGameEnd);
    };
  }, [controller]);

  useEffect(() => {
    if (isOpen) {
      townController.pause();
    }
    return () => {
      if (isOpen) {
        townController.unPause();
      }
    };
  }, [isOpen, townController]);

  let headline: string;
  if (ejected === 'SKIP') {
    headline = 'No one was ejected. (Skipped)';
  } else if (ejected === 'TIE') {
    headline = 'No one was ejected. (Tie)';
  } else if (ejected) {
    headline = `${crewProfiles.displayNameOf(ejected.id, ejected.userName)} was ejected.`;
  } else {
    headline = 'No one was ejected.';
  }

  const voteCounts = new Map<string, number>();
  (controller.votes ?? []).forEach(({ target }) =>
    voteCounts.set(target, (voteCounts.get(target) ?? 0) + 1),
  );
  const nameOf = (id: string) =>
    id === 'SKIP'
      ? 'Skipped'
      : crewProfiles.displayNameOf(
          id,
          controller.players.find(p => p.id === id)?.userName ?? controller.playerNames?.[id] ?? id,
        );

  return (
    <Modal isOpen={isOpen} onClose={() => {}} size='full' closeOnOverlayClick={false}>
      <ModalOverlay bg={kitColours.night} />
      <ModalContent {...kitScreenProps(kitScreens.eject)} bgPosition='left center'>
        <ModalBody p={0} position='relative' h='100vh' overflow='hidden'>
          {ejected && ejected !== 'SKIP' && ejected !== 'TIE' ? (
            // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
            // The ejected crewmate tumbles away in their own suit colour.
            <Box
              position='absolute'
              left='11vw'
              top='30vh'
              pointerEvents='none'
              data-testid='eject-reveal-tumble'
              sx={kitMotion(`${kitTumble} 7s cubic-bezier(0.2, 0.5, 0.5, 1) both`)}>
              <CrewPortrait
                colour={crewColourCss(ejected.id)}
                height='26vh'
                pose='tumble'
                look={lookOf(crewProfiles.profileOf(ejected.id))}
              />
            </Box>
          ) : (
            <Image
              src={kitPose('meeting_shrug')}
              alt=''
              position='absolute'
              left='calc(50% - 16vh)'
              top='16vh'
              w='32vh'
              h='36vh'
              objectFit='contain'
              pointerEvents='none'
              sx={kitMotion(`${kitRiseIn} 520ms ease-out both`)}
            />
          )}
          <VStack spacing={3} position='absolute' left={0} right={0} top='60vh' px={6}>
            <Heading
              as='h1'
              fontFamily={KIT_DISPLAY_FONT}
              fontWeight='normal'
              fontSize='clamp(26px, 6.2vh, 64px)'
              lineHeight={1.1}
              color={kitColours.cream}
              textShadow={KIT_EXTRUDE}
              sx={kitMotion(`${kitRiseIn} 520ms 200ms ease-out both`)}
              data-testid='eject-reveal-headline'>
              {headline}
            </Heading>
            <HStack justify='center' spacing={2} wrap='wrap' data-testid='eject-reveal-votes'>
              {[...voteCounts].map(([target, count]) => (
                <Badge
                  key={target}
                  {...kitChipProps(target === 'SKIP' ? 'seafoam' : 'amber')}
                  fontSize='13px'>
                  {nameOf(target)}: {count}
                </Badge>
              ))}
            </HStack>
            {voteCounts.size === 0 && (
              <Text fontSize='md' fontWeight={700} color={kitColours.muted}>
                No votes were cast.
              </Text>
            )}
          </VStack>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}
