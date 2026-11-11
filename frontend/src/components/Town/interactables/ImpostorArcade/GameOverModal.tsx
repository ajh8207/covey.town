import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  HStack,
  Modal,
  ModalBody,
  ModalContent,
  ModalOverlay,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tr,
  VStack,
} from '@chakra-ui/react';
import React, { useCallback, useEffect, useState } from 'react';
import ImpostorSessionController from '../../../../classes/interactable/ImpostorSessionController';
import PlayerController from '../../../../classes/PlayerController';
import useTownController from '../../../../hooks/useTownController';
import { crewProfiles } from '../../../../classes/impostor/crew/CrewProfile';
import { KIT_DISPLAY_FONT } from '../../../../classes/impostor/hud/KitStyle';
import { ImpostorRole, ImpostorTeam, ImpostorWinReason } from '../../../../types/CoveyTownSocket';
import {
  NAME_TAG_CREW_COLOUR,
  NAME_TAG_IMPOSTOR_COLOUR,
} from '../../../../classes/impostor/crew/NameTag';
import CrewLineup, { CrewLineupMember, ourIDIn } from './CrewLineup';
import {
  kitColours,
  KIT_EXTRUDE,
  kitScreens,
  kitStampIn,
  kitButtonProps,
  kitChipProps,
  kitMotion,
  kitPanelProps,
  kitScreenProps,
  kitStageBottom,
  kitStageLeft,
} from './GraveyardKit';

/** The width divided by the height of the two win paintings. */
const WIN_PAINTING_ASPECT = 5504 / 3072;

export interface GameOverModalProps {
  controller: ImpostorSessionController;
  isOpen?: boolean;
  onClose?: () => void;
  onReturnToLobby?: () => void;
  onExitToTown?: () => void;
}

/**
 * GameOverModal displays the victory or defeat announcement, win reason,
 * and complete reveal of all players' secret roles when an Impostor match ends.
 *
 * Responsibilities:
 * - Displays "VICTORY" or "DEFEAT" based on the local player's role and winning team.
 * - Displays the winning team announcement and human-readable win reason.
 * - Displays the full player roster with true roles and final status (Alive / Eliminated).
 * - Provides "Return to Lobby" and "Exit to Town" navigation buttons.
 */
export default function GameOverModal({
  controller,
  isOpen: controlledIsOpen,
  onClose: controlledOnClose,
  onReturnToLobby,
  onExitToTown,
}: GameOverModalProps): JSX.Element {
  const townController = useTownController();

  const [winner, setWinner] = useState<ImpostorTeam | undefined>(controller.winner);
  const [winReason, setWinReason] = useState<ImpostorWinReason | undefined>(controller.winReason);
  const [finalRoles, setFinalRoles] = useState<Readonly<Record<string, ImpostorRole>> | undefined>(
    controller.finalRoles,
  );
  const [players, setPlayers] = useState<PlayerController[]>(controller.players);
  const [deadPlayers, setDeadPlayers] = useState<PlayerController[]>(controller.deadPlayers);
  const [myRole, setMyRole] = useState<ImpostorRole | undefined>(controller.myRole);
  const [hasDismissed, setHasDismissed] = useState(false);
  const [countdown, setCountdown] = useState<number>(10);

  const isUserInGame = useCallback(() => {
    if (hasDismissed) {
      return false;
    }
    const ourId = townController?.ourPlayer?.id;
    const inShip = townController?.inShipScene ?? false;
    const isPlayer = controller.isPlayer;
    if (controller.finalRoles !== undefined) {
      return (inShip || isPlayer) && ourId !== undefined && ourId in controller.finalRoles;
    }
    return inShip || isPlayer;
  }, [controller.finalRoles, controller.isPlayer, hasDismissed, townController]);

  const wasInGame = isUserInGame();
  const [internalIsOpen, setInternalIsOpen] = useState<boolean>(
    controller.status === 'OVER' && wasInGame,
  );

  const isControlled = controlledIsOpen !== undefined;
  const showModal = isControlled ? controlledIsOpen : internalIsOpen;

  useEffect(() => {
    if (showModal) {
      townController?.pause();
    }
    return () => {
      if (showModal) {
        townController?.unPause();
      }
    };
  }, [showModal, townController]);

  useEffect(() => {
    const updateGameOverState = () => {
      if (controller.status === 'OVER') {
        setWinner(controller.winner);
        setWinReason(controller.winReason);
        setFinalRoles(controller.finalRoles);
        setPlayers(controller.players);
        setDeadPlayers(controller.deadPlayers);
        setMyRole(controller.myRole);
      }

      const inGame = isUserInGame();

      if (controller.status === 'OVER' && inGame) {
        setInternalIsOpen(true);
      } else if (controller.status === 'IN_PROGRESS') {
        setInternalIsOpen(false);
        setHasDismissed(false);
      }
    };

    controller.addListener('gameUpdated', updateGameOverState);
    controller.addListener('gameEnd', updateGameOverState);

    const initialInGame = isUserInGame();

    if (controller.status === 'OVER' && initialInGame) {
      setInternalIsOpen(true);
    }

    return () => {
      controller.removeListener('gameUpdated', updateGameOverState);
      controller.removeListener('gameEnd', updateGameOverState);
    };
  }, [controller, isUserInGame, townController]);

  const handleClose = () => {
    setInternalIsOpen(false);
    setHasDismissed(true);
    townController?.exitShipScene();
    townController?.unPause();
    if (controlledOnClose) {
      controlledOnClose();
    }
  };

  const handleReturnToLobby = async () => {
    setInternalIsOpen(false);
    setHasDismissed(true);
    townController?.unPause();
    if (controlledOnClose) {
      controlledOnClose();
    }
    if (onReturnToLobby) {
      onReturnToLobby();
    } else {
      if (!townController?.inShipScene) {
        townController?.launchShipScene();
      }
      townController?.unPause();
      try {
        await controller.joinGame();
      } catch {
        townController?.exitShipScene();
      }
    }
  };

  const handleExitToTown = useCallback(async () => {
    setInternalIsOpen(false);
    setHasDismissed(true);
    townController?.exitShipScene();
    townController?.unPause();
    if (controlledOnClose) {
      controlledOnClose();
    }
    if (onExitToTown) {
      onExitToTown();
    } else {
      try {
        await controller.leaveGame();
      } catch {
        // ignore
      }
    }
  }, [controlledOnClose, controller, onExitToTown, townController]);

  useEffect(() => {
    if (!showModal) {
      setCountdown(10);
      return undefined;
    }
    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [showModal]);

  useEffect(() => {
    if (showModal && countdown === 0) {
      handleExitToTown();
    }
  }, [countdown, handleExitToTown, showModal]);

  // Determine outcome
  const hasRole = myRole !== undefined;
  const isVictory =
    hasRole &&
    ((winner === 'Crewmates' && myRole === 'Crewmate') ||
      (winner === 'Impostors' && myRole === 'Impostor'));
  const isDefeat = hasRole && !isVictory && winner !== undefined;

  const outcomeTitle = isVictory ? 'VICTORY' : isDefeat ? 'DEFEAT' : 'MATCH CONCLUDED';
  const outcomeColor = isVictory
    ? kitColours.seafoam
    : isDefeat
    ? kitColours.coral
    : kitColours.amber;
  const winPainting = winner === 'Crewmates' ? kitScreens.winCrew : kitScreens.winImpostor;
  const ourID = ourIDIn(townController);
  const winningRole: ImpostorRole = winner === 'Impostors' ? 'Impostor' : 'Crewmate';
  const winners: CrewLineupMember[] =
    winner && finalRoles
      ? Object.keys(finalRoles)
          .filter(id => finalRoles[id] === winningRole)
          .map(id => ({
            id,
            name: crewProfiles.displayNameOf(
              id,
              controller.playerNames?.[id] ??
                players.find(p => p.id === id)?.userName ??
                townController.players.find(p => p.id === id)?.userName ??
                id,
            ),
          }))
      : [];

  const formatWinReason = (reason?: ImpostorWinReason): string => {
    switch (reason) {
      case 'TASKS_COMPLETED':
        return 'All tasks have been completed by the Crewmates!';
      case 'ALL_IMPOSTORS_EJECTED':
        return 'All Impostors were identified and ejected from the ship!';
      case 'CREWMATES_ELIMINATED':
        return 'The Impostors have successfully eliminated the Crew!';
      case 'OPPONENT_DISCONNECTED':
        return 'Match concluded due to player departure.';
      default:
        return winner ? `${winner} have won the game!` : 'Match concluded.';
    }
  };

  return (
    <Modal isOpen={showModal} onClose={handleClose} size='full' closeOnOverlayClick={false}>
      <ModalOverlay bg={kitColours.night} />
      <ModalContent {...kitScreenProps(winner ? winPainting : kitScreens.title)}>
        <ModalBody p={0} position='relative' h='100vh'>
          {/* AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
              The winning team stands on the stage in their suit colours, names above (red when
              the Impostors win), as in the genre's victory screen. */}
          {winners.length > 0 && (
            <Box display={{ base: 'none', lg: 'block' }}>
              <CrewLineup
                crew={winners}
                ourID={ourID}
                nameColour={
                  winner === 'Impostors' ? NAME_TAG_IMPOSTOR_COLOUR : NAME_TAG_CREW_COLOUR
                }
                bottom={kitStageBottom(0.8239, WIN_PAINTING_ASPECT)}
                centreX={kitStageLeft(0.37, WIN_PAINTING_ASPECT)}
                heightVh={34}
                maxGapVh={14}
                widthShare={0.46}
                testID='game-over-winners'
              />
            </Box>
          )}
          <Flex
            position='relative'
            zIndex={1}
            h='100vh'
            direction={{ base: 'column', lg: 'row' }}
            align='stretch'>
            {/* The outcome sits centred across the top, clear of the moon and of the panel. */}
            <VStack
              position={{ base: 'relative', lg: 'absolute' }}
              top={{ lg: '4vh' }}
              left={{ lg: 0 }}
              right={{ lg: 0 }}
              minW={0}
              spacing={1}
              pt={{ base: 3, lg: 0 }}
              px={4}
              textAlign='center'
              pointerEvents='none'>
              <Heading
                as='h1'
                fontFamily={KIT_DISPLAY_FONT}
                fontWeight='normal'
                fontSize='clamp(38px, 8.5vh, 88px)'
                lineHeight={1.05}
                color={outcomeColor}
                textShadow={KIT_EXTRUDE}
                sx={kitMotion(`${kitStampIn} 420ms cubic-bezier(0.2, 1.4, 0.4, 1) both`)}
                data-testid='game-over-outcome-title'>
                {outcomeTitle}
              </Heading>
              <Heading
                as='h2'
                fontFamily={KIT_DISPLAY_FONT}
                fontWeight='normal'
                fontSize='clamp(17px, 2.8vh, 28px)'
                color={kitColours.cream}
                textShadow={KIT_EXTRUDE}
                data-testid='game-over-winner-announcement'>
                {winner ? `${winner} Win!` : 'No Winner'}
              </Heading>
              <Text
                fontSize='clamp(14px, 1.9vh, 18px)'
                fontWeight={700}
                textShadow={`0 1px 3px ${kitColours.ink}`}
                data-testid='game-over-win-reason'>
                {formatWinReason(winReason)}
              </Text>
            </VStack>
            <Box flex='1' display={{ base: 'none', lg: 'block' }} />

            <Flex
              flex='none'
              direction='column'
              justify={{ base: 'center', lg: 'flex-end' }}
              pb={{ base: 0, lg: '6vh' }}
              w={{ base: '100%', lg: 'min(690px, 54vw)' }}
              pr={{ base: 2, lg: '3vw' }}
              pl={{ base: 2, lg: 0 }}>
              <VStack {...kitPanelProps('lg')} spacing={3} align='stretch' p={1}>
                <Box maxH='min(290px, 36vh)' overflowY='auto'>
                  <Heading
                    as='h3'
                    fontFamily={KIT_DISPLAY_FONT}
                    fontWeight='normal'
                    fontSize='13px'
                    color={kitColours.amber}
                    mb={2}
                    textAlign='left'>
                    Final Role &amp; Status Reveal
                  </Heading>

                  <Table
                    size='sm'
                    variant='simple'
                    sx={{ 'th, td': { borderColor: kitColours.glass, px: 2 } }}>
                    <Thead>
                      <Tr>
                        <Th color={kitColours.seafoam}>Player</Th>
                        <Th color={kitColours.seafoam}>Role</Th>
                        <Th color={kitColours.seafoam}>Status</Th>
                      </Tr>
                    </Thead>
                    <Tbody data-testid='game-over-roster-body'>
                      {(finalRoles ? Object.keys(finalRoles) : players.map(p => p.id)).map(
                        playerId => {
                          const playerObj = players.find(p => p.id === playerId);
                          const userName =
                            controller.playerNames?.[playerId] ??
                            playerObj?.userName ??
                            townController.players.find(p => p.id === playerId)?.userName ??
                            playerId;
                          const resolvedName = crewProfiles.displayNameOf(playerId, userName);
                          const isDead =
                            deadPlayers.some(dp => dp.id === playerId) ||
                            (controller.alivePlayerIDs.length > 0 &&
                              !controller.alivePlayerIDs.includes(playerId));
                          const revealedRole =
                            finalRoles?.[playerId] ??
                            (playerId === townController.ourPlayer.id ? myRole : undefined);
                          const isCurrentUser = playerId === townController.ourPlayer.id;

                          return (
                            <Tr key={playerId}>
                              <Td fontWeight={isCurrentUser ? 'bold' : 'normal'}>
                                <HStack spacing={2}>
                                  <Text>{resolvedName}</Text>
                                  {isCurrentUser && <Badge {...kitChipProps('amber')}>YOU</Badge>}
                                </HStack>
                              </Td>
                              <Td>
                                {revealedRole === 'Impostor' ? (
                                  <Badge
                                    {...kitChipProps('coral')}
                                    data-testid={`role-badge-${playerId}`}>
                                    IMPOSTOR
                                  </Badge>
                                ) : revealedRole === 'Crewmate' ? (
                                  <Badge
                                    {...kitChipProps('seafoam')}
                                    data-testid={`role-badge-${playerId}`}>
                                    CREWMATE
                                  </Badge>
                                ) : (
                                  <Badge {...kitChipProps('muted')}>UNKNOWN</Badge>
                                )}
                              </Td>
                              <Td>
                                {isDead ? (
                                  <Badge {...kitChipProps('muted')}>Eliminated</Badge>
                                ) : (
                                  <Badge {...kitChipProps('seafoam')}>Alive</Badge>
                                )}
                              </Td>
                            </Tr>
                          );
                        },
                      )}
                    </Tbody>
                  </Table>
                </Box>

                <VStack spacing={2}>
                  <Text fontSize='sm' color={kitColours.muted}>
                    Auto-returning to Covey Town in {countdown}s
                  </Text>
                  <HStack spacing={3}>
                    <Button
                      {...kitButtonProps('amber', 46)}
                      onClick={handleReturnToLobby}
                      data-testid='game-over-return-lobby-btn'>
                      Return to Lobby
                    </Button>
                    <Button
                      {...kitButtonProps('quiet', 46)}
                      onClick={handleExitToTown}
                      data-testid='game-over-exit-town-btn'>
                      Exit to Town ({countdown}s)
                    </Button>
                  </HStack>
                </VStack>
              </VStack>
            </Flex>
          </Flex>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}
