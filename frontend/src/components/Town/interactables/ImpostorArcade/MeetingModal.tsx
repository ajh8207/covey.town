import {
  Box,
  Button,
  Heading,
  HStack,
  Image,
  Modal,
  ModalBody,
  ModalContent,
  ModalOverlay,
  Text,
  useToast,
} from '@chakra-ui/react';
import React, { useEffect, useState } from 'react';
import ImpostorSessionController, {
  useImpostorPhase,
} from '../../../../classes/interactable/ImpostorSessionController';
import PlayerController from '../../../../classes/PlayerController';
import useTownController from '../../../../hooks/useTownController';
import { crewProfiles } from '../../../../classes/impostor/crew/CrewProfile';
import { KIT_DIGIT_FONT, KIT_DISPLAY_FONT } from '../../../../classes/impostor/hud/KitStyle';
import { GameStatus, PlayerID } from '../../../../types/CoveyTownSocket';
import {
  kitColours,
  kitSlideUp,
  crewColourCss,
  kitArt,
  kitButtonProps,
  kitMotion,
  useFitScale,
} from './GraveyardKit';
import CrewPortrait from './CrewPortrait';
import { lookOf } from '../../../../classes/impostor/cosmetics/CosmeticsCatalogue';
import { nameplateStyle } from '../../../../classes/impostor/cosmetics/Nameplates';

/** The tablet art's size, in pixels. Everything on it is laid out in these pixels, then scaled. */
const TABLET_WIDTH = 1280;
const TABLET_HEIGHT = 720;

/** Top left corner of each of the ten vote plates on the tablet (art kit nineslice.json). */
const PLATE_SLOTS: ReadonlyArray<[number, number]> = [
  [88, 140],
  [640, 140],
  [88, 225],
  [640, 225],
  [88, 310],
  [640, 310],
  [88, 395],
  [640, 395],
  [88, 480],
  [640, 480],
];

/** Size of one vote plate on the tablet, in pixels. */
const PLATE_WIDTH = 552;
const PLATE_HEIGHT = 94;

/** Radius and thickness of the timer dial's arc, in pixels of its 72 pixel box. */
const DIAL_RADIUS = 24;
const DIAL_THICKNESS = 5;

/** The label shown under a name, and the status stamp's look. */
const stampProps = {
  as: 'span' as const,
  position: 'absolute' as const,
  left: '412px',
  top: '31px',
  px: '10px',
  py: '3px',
  fontFamily: KIT_DISPLAY_FONT,
  fontSize: '19px',
  fontWeight: 'normal',
  lineHeight: 1.2,
  borderWidth: '3px',
  borderRadius: '8px',
  transform: 'rotate(-5deg)',
};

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
  const tabletScale = useFitScale(TABLET_WIDTH, TABLET_HEIGHT);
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

  const callerID = controller.meetingCaller?.id;
  const phaseSeconds =
    (phase === 'VOTING'
      ? controller.settings?.votingDurationSec
      : controller.settings?.discussionDurationSec) ?? 0;
  const timeLeft = phaseSeconds > 0 ? Math.min(1, secondsLeft / phaseSeconds) : 0;
  let dialColour = phase === 'VOTING' ? kitColours.amber : kitColours.seafoam;
  if (secondsLeft <= 10) {
    dialColour = kitColours.coral;
  }
  const dialLength = 2 * Math.PI * DIAL_RADIUS;

  /** The name of the plate art that matches a player's state. */
  const plateArt = (playerID: PlayerID, isDead: boolean, hasVoted: boolean) => {
    if (isDead) {
      return 'plate_eliminated';
    }
    if (pendingTarget === playerID) {
      return 'plate_selected';
    }
    if (playerID === ourID) {
      return 'plate_you';
    }
    if (hasVoted) {
      return 'plate_voted';
    }
    return playerID === callerID ? 'plate_caller' : 'plate_alive';
  };

  /** The small line under a player's name. */
  const plateNote = (playerID: PlayerID, isDead: boolean) => {
    if (isDead) {
      return 'NOT RESPONDING';
    }
    if (pendingTarget === playerID) {
      return 'YOUR PICK?';
    }
    if (playerID === ourID) {
      return 'YOU';
    }
    return playerID === callerID ? 'CALLED THE MEETING' : '';
  };

  return (
    <Modal isOpen={isOpen} onClose={() => {}} size='full' closeOnOverlayClick={false}>
      <ModalOverlay bg='rgba(16, 19, 38, 0.74)' />
      <ModalContent
        bg='transparent'
        boxShadow='none'
        m={0}
        minH='100vh'
        maxW='100vw'
        display='flex'
        alignItems='center'
        justifyContent='center'
        overflow='hidden'>
        <ModalBody
          p={0}
          flex='none'
          w={`${TABLET_WIDTH * tabletScale}px`}
          h={`${TABLET_HEIGHT * tabletScale}px`}>
          <Box
            w={`${TABLET_WIDTH}px`}
            h={`${TABLET_HEIGHT}px`}
            transform={`scale(${tabletScale})`}
            transformOrigin='top left'>
            <Box
              position='relative'
              w='100%'
              h='100%'
              bgImage={`url(${kitArt('tablet_frame.png')})`}
              bgSize='100% 100%'
              color={kitColours.cream}
              sx={kitMotion(`${kitSlideUp} 450ms ease-out both`)}>
              <Heading
                as='h1'
                position='absolute'
                top='52px'
                left={0}
                right={0}
                textAlign='center'
                fontFamily={KIT_DISPLAY_FONT}
                fontWeight='normal'
                fontSize='42px'
                color={kitColours.amber}>
                {phase === 'VOTING' ? 'WHO IS THE IMPOSTOR?' : 'DISCUSS!'}
              </Heading>
              {controller.meetingCaller?.userName && (
                <Text
                  position='absolute'
                  top='104px'
                  left={0}
                  right={0}
                  textAlign='center'
                  fontSize='20px'
                  fontWeight={700}>
                  <Text as='span' color={kitColours.seafoam}>
                    {crewProfiles.displayNameOf(
                      controller.meetingCaller.id,
                      controller.meetingCaller.userName,
                    )}
                  </Text>{' '}
                  called this meeting
                </Text>
              )}

              <Box data-testid='meeting-voting-grid'>
                {players.map((player, index) => {
                  const isDead = !aliveIDs.includes(player.id);
                  const hasVoted = votedIDs.includes(player.id);
                  const [left, top] = PLATE_SLOTS[index % PLATE_SLOTS.length];
                  const note = plateNote(player.id, isDead);
                  return (
                    <Button
                      key={player.id}
                      variant='unstyled'
                      display='block'
                      position='absolute'
                      left={`${left}px`}
                      top={`${top}px`}
                      w={`${PLATE_WIDTH}px`}
                      h={`${PLATE_HEIGHT}px`}
                      textAlign='left'
                      fontWeight='normal'
                      bgImage={`url(${kitArt(`${plateArt(player.id, isDead, hasVoted)}.png`)})`}
                      bgSize='100% 100%'
                      transition='filter 120ms ease'
                      _hover={{ filter: 'brightness(1.12)', _disabled: { filter: 'none' } }}
                      _disabled={{ opacity: 1, cursor: 'default' }}
                      _focus={{ boxShadow: 'none', filter: 'brightness(1.12)' }}
                      isDisabled={!canVote || isDead}
                      onClick={() => setPendingTarget(player.id)}
                      data-testid={`vote-btn-${player.id}`}>
                      <Box
                        as='span'
                        display='block'
                        position='absolute'
                        left='24px'
                        top='21px'
                        w='52px'
                        h='52px'
                        borderRadius='full'
                        overflow='hidden'
                        opacity={isDead ? 0.4 : 1}
                        bg='rgba(12, 10, 26, 0.55)'
                        data-testid={`vote-portrait-${player.id}`}>
                        {/* AI assistance: written with Claude Code, prompted by Kush; see the PR
                            discussion. The crewmate in their suit colour, head and chest. */}
                        {/* with a hat the crewmate is drawn smaller and lower, so that the
                            round window never cuts the hat off */}
                        <Box
                          as='span'
                          display='block'
                          position='absolute'
                          left={crewProfiles.profileOf(player.id).hat ? '11px' : '6px'}
                          top={crewProfiles.profileOf(player.id).hat ? '19px' : '3px'}>
                          <CrewPortrait
                            colour={crewColourCss(player.id)}
                            height={crewProfiles.profileOf(player.id).hat ? '48px' : '64px'}
                            look={lookOf(crewProfiles.profileOf(player.id))}
                          />
                        </Box>
                      </Box>
                      <Text
                        as={isDead ? 's' : 'span'}
                        position='absolute'
                        left='98px'
                        top={note ? '17px' : '31px'}
                        maxW='300px'
                        // a name plate shortens the name itself; cutting here would flatten
                        // the plate's ends and square off its glow
                        overflow={
                          !isDead && crewProfiles.profileOf(player.id).nameplate
                            ? 'visible'
                            : 'hidden'
                        }
                        textOverflow='ellipsis'
                        whiteSpace='nowrap'
                        fontSize='24px'
                        fontWeight={700}
                        lineHeight={1.2}
                        color={isDead ? kitColours.muted : kitColours.cream}>
                        <Box
                          as='span'
                          style={nameplateStyle(
                            isDead ? undefined : crewProfiles.profileOf(player.id).nameplate,
                          )}
                          data-testid={`vote-name-${player.id}`}>
                          {crewProfiles.displayNameOf(player.id, player.userName)}
                        </Box>
                      </Text>
                      {note && (
                        <Text
                          as='span'
                          position='absolute'
                          left='98px'
                          top='50px'
                          fontFamily={KIT_DIGIT_FONT}
                          fontSize='21px'
                          lineHeight={1}
                          color={kitColours.seafoam}>
                          {note}
                        </Text>
                      )}
                      {isDead ? (
                        <Text
                          {...stampProps}
                          color={kitColours.coral}
                          borderColor={kitColours.coral}>
                          DEAD
                        </Text>
                      ) : (
                        hasVoted && (
                          <Text
                            {...stampProps}
                            color={kitColours.amber}
                            borderColor={kitColours.amber}>
                            VOTED
                          </Text>
                        )
                      )}
                    </Button>
                  );
                })}
              </Box>

              {canVote && pendingTarget !== undefined ? (
                <HStack
                  position='absolute'
                  left='96px'
                  top='588px'
                  w='800px'
                  spacing={4}
                  justify='flex-start'>
                  <Text fontSize='22px' fontWeight={700} data-testid='vote-confirm-prompt'>
                    {pendingTarget === 'SKIP'
                      ? 'Skip voting?'
                      : `Vote for ${crewProfiles.displayNameOf(
                          pendingTarget,
                          players.find(p => p.id === pendingTarget)?.userName ?? pendingTarget,
                        )}?`}
                  </Text>
                  <Button
                    {...kitButtonProps('amber', 50)}
                    onClick={confirmVote}
                    data-testid='vote-confirm-btn'>
                    Confirm
                  </Button>
                  <Button
                    {...kitButtonProps('quiet', 50)}
                    onClick={() => setPendingTarget(undefined)}
                    data-testid='vote-cancel-btn'>
                    Cancel
                  </Button>
                </HStack>
              ) : (
                <>
                  <Button
                    {...kitButtonProps('amber', 60)}
                    position='absolute'
                    left='96px'
                    top='584px'
                    w='200px'
                    isDisabled={!canVote}
                    onClick={() => setPendingTarget('SKIP')}
                    data-testid='vote-skip-btn'>
                    Skip Vote
                  </Button>
                  <Text
                    position='absolute'
                    left='320px'
                    top='600px'
                    fontFamily={KIT_DIGIT_FONT}
                    fontSize='26px'
                    color={kitColours.seafoam}>
                    {phase === 'VOTING' ? 'PICK A PLATE TO VOTE, OR SKIP' : 'TALK IT OVER'}
                  </Text>
                </>
              )}

              <Text
                position='absolute'
                right={`${TABLET_WIDTH - 1100}px`}
                top='598px'
                fontFamily={KIT_DIGIT_FONT}
                fontSize='32px'
                lineHeight={1}
                color={dialColour}
                data-testid='meeting-timer'>
                {phase === 'VOTING' ? 'Voting ends' : 'Voting begins'} in {secondsLeft}s
              </Text>
              <Box position='absolute' left='1116px' top='578px' w='72px' h='72px'>
                <Image
                  src={kitArt('timer_dial_ring.png')}
                  alt=''
                  position='absolute'
                  inset={0}
                  w='72px'
                />
                <svg
                  width='72'
                  height='72'
                  viewBox='0 0 72 72'
                  style={{ position: 'absolute', inset: 0 }}
                  aria-hidden='true'>
                  <circle
                    cx='36'
                    cy='36'
                    r={DIAL_RADIUS}
                    fill='none'
                    stroke={dialColour}
                    strokeWidth={DIAL_THICKNESS}
                    strokeLinecap='round'
                    strokeDasharray={`${dialLength * timeLeft} ${dialLength}`}
                    transform='rotate(-90 36 36)'
                    style={{ transition: 'stroke-dasharray 1s linear' }}
                  />
                </svg>
                <Image
                  src={kitArt('timer_dial_center.png')}
                  alt=''
                  position='absolute'
                  inset={0}
                  w='72px'
                />
              </Box>
            </Box>
          </Box>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}
