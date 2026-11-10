import {
  Badge,
  Button,
  Heading,
  HStack,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  SimpleGrid,
  Text,
  useToast,
} from '@chakra-ui/react';
import React, { useEffect, useState } from 'react';
import ImpostorSessionController, {
  useImpostorPhase,
} from '../../../../classes/interactable/ImpostorSessionController';
import PlayerController from '../../../../classes/PlayerController';
import useTownController from '../../../../hooks/useTownController';
import { GameStatus, PlayerID } from '../../../../types/CoveyTownSocket';

export interface MeetingModalProps {
  controller: ImpostorSessionController;
}

/**
 * MeetingModal is shown to everyone during the DISCUSSION and VOTING phases of an emergency
 * meeting.
 *
 * Responsibilities:
 * - Counts down the seconds left in the current phase.
 * - Displays a grid of the match's players, marking who is dead and who has already voted.
 * - During VOTING, lets a living player who has not voted yet pick a living player or skip, then
 *   confirm or cancel that choice before the vote is cast.
 */
export default function MeetingModal({ controller }: MeetingModalProps): JSX.Element {
  const townController = useTownController();
  const toast = useToast();
  const phase = useImpostorPhase(controller);
  const [status, setStatus] = useState<GameStatus | undefined>(controller.status);
  const [players, setPlayers] = useState<PlayerController[]>(controller.players);
  const [aliveIDs, setAliveIDs] = useState<ReadonlyArray<PlayerID>>(controller.alivePlayerIDs);
  const [votedIDs, setVotedIDs] = useState<PlayerID[]>(controller.hasVoted.map(p => p.id));
  const [secondsLeft, setSecondsLeft] = useState<number>(controller.meetingTimerSec ?? 0);
  const [pendingTarget, setPendingTarget] = useState<PlayerID | 'SKIP' | undefined>(undefined);

  const isOpen = status !== 'OVER' && (phase === 'DISCUSSION' || phase === 'VOTING');

  useEffect(() => {
    const onGameUpdated = () => {
      setStatus(controller.status);
      setPlayers(controller.players);
      setAliveIDs(controller.alivePlayerIDs);
    };
    const onGameEnd = () => {
      setStatus('OVER');
    };
    const onHasVotedChanged = (voters: PlayerController[]) => setVotedIDs(voters.map(p => p.id));
    controller.addListener('gameUpdated', onGameUpdated);
    controller.addListener('gameEnd', onGameEnd);
    controller.addListener('hasVotedChanged', onHasVotedChanged);
    return () => {
      controller.removeListener('gameUpdated', onGameUpdated);
      controller.removeListener('gameEnd', onGameEnd);
      controller.removeListener('hasVotedChanged', onHasVotedChanged);
    };
  }, [controller]);

  // The server sends the time left only when a phase begins, so count down locally from there
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    setSecondsLeft(controller.meetingTimerSec ?? 0);
    setPendingTarget(undefined);
    const timer = setInterval(() => setSecondsLeft(prev => Math.max(0, prev - 1)), 1000);
    return () => clearInterval(timer);
  }, [controller, isOpen, phase]);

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

  const ourID = townController.ourPlayer.id;
  const canVote = phase === 'VOTING' && aliveIDs.includes(ourID) && !votedIDs.includes(ourID);

  const confirmVote = async () => {
    if (pendingTarget === undefined) {
      return;
    }
    const target = pendingTarget;
    setPendingTarget(undefined);
    try {
      await controller.castVote(target);
    } catch (e) {
      toast({
        title: 'Could not cast vote',
        description: (e as Error).toString(),
        status: 'error',
      });
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={() => {}} isCentered size='2xl' closeOnOverlayClick={false}>
      <ModalOverlay bg='blackAlpha.800' backdropFilter='blur(6px)' />
      <ModalContent
        bg='gray.900'
        color='white'
        borderWidth='3px'
        borderColor='orange.400'
        borderRadius='xl'
        p={4}
        textAlign='center'>
        <ModalHeader pb={0}>
          <Heading as='h1' size='xl' letterSpacing='wider' color='orange.300'>
            {phase === 'VOTING' ? 'WHO IS THE IMPOSTOR?' : 'DISCUSS!'}
          </Heading>
          <Text fontSize='md' color='gray.300' mt={2} data-testid='meeting-timer'>
            {phase === 'VOTING' ? 'Voting ends' : 'Voting begins'} in {secondsLeft}s
          </Text>
        </ModalHeader>

        <ModalBody py={4}>
          <SimpleGrid columns={2} spacing={3} data-testid='meeting-voting-grid'>
            {players.map(player => {
              const isDead = !aliveIDs.includes(player.id);
              const hasVoted = votedIDs.includes(player.id);
              return (
                <Button
                  key={player.id}
                  h='auto'
                  py={3}
                  justifyContent='space-between'
                  colorScheme='gray'
                  variant={pendingTarget === player.id ? 'solid' : 'outline'}
                  color='white'
                  isDisabled={!canVote || isDead}
                  onClick={() => setPendingTarget(player.id)}
                  data-testid={`vote-btn-${player.id}`}>
                  <Text as={isDead ? 's' : 'span'}>{player.userName}</Text>
                  {isDead ? (
                    <Badge colorScheme='red'>DEAD</Badge>
                  ) : (
                    hasVoted && <Badge colorScheme='green'>VOTED</Badge>
                  )}
                </Button>
              );
            })}
          </SimpleGrid>
        </ModalBody>

        <ModalFooter justifyContent='center'>
          {canVote && pendingTarget !== undefined ? (
            <HStack spacing={3}>
              <Text data-testid='vote-confirm-prompt'>
                {pendingTarget === 'SKIP'
                  ? 'Skip voting?'
                  : `Vote for ${players.find(p => p.id === pendingTarget)?.userName}?`}
              </Text>
              <Button colorScheme='green' onClick={confirmVote} data-testid='vote-confirm-btn'>
                Confirm
              </Button>
              <Button
                variant='outline'
                color='white'
                onClick={() => setPendingTarget(undefined)}
                data-testid='vote-cancel-btn'>
                Cancel
              </Button>
            </HStack>
          ) : (
            <Button
              colorScheme='blue'
              isDisabled={!canVote}
              onClick={() => setPendingTarget('SKIP')}
              data-testid='vote-skip-btn'>
              Skip Vote
            </Button>
          )}
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
