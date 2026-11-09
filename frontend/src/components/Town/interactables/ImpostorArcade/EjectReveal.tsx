import {
  Badge,
  Heading,
  HStack,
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
import { GameStatus } from '../../../../types/CoveyTownSocket';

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
    headline = `${ejected.userName} was ejected.`;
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
      : controller.players.find(p => p.id === id)?.userName ?? controller.playerNames?.[id] ?? id;

  return (
    <Modal isOpen={isOpen} onClose={() => {}} isCentered size='xl' closeOnOverlayClick={false}>
      <ModalOverlay bg='black' />
      <ModalContent bg='gray.900' color='white' borderRadius='xl' p={4} textAlign='center'>
        <ModalBody py={8}>
          <VStack spacing={5}>
            <Heading as='h1' size='xl' letterSpacing='wider' data-testid='eject-reveal-headline'>
              {headline}
            </Heading>
            <HStack justify='center' spacing={2} wrap='wrap' data-testid='eject-reveal-votes'>
              {[...voteCounts].map(([target, count]) => (
                <Badge key={target} colorScheme={target === 'SKIP' ? 'blue' : 'orange'} px={2}>
                  {nameOf(target)}: {count}
                </Badge>
              ))}
            </HStack>
            {voteCounts.size === 0 && (
              <Text fontSize='sm' color='gray.400'>
                No votes were cast.
              </Text>
            )}
          </VStack>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}
