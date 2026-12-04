// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  Badge,
  Box,
  Button,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  HStack,
  Image,
  Input,
  Modal,
  ModalBody,
  ModalContent,
  ModalOverlay,
  SimpleGrid,
  Text,
  VStack,
  keyframes,
  useToast,
} from '@chakra-ui/react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CREW_COLOURS } from '../../../../classes/impostor/crew/CrewLook';
import { COSMETIC_SLOTS, lookOf } from '../../../../classes/impostor/cosmetics/CosmeticsCatalogue';
import {
  CREW_COLOUR_NAMES,
  DISPLAY_NAME_MAX,
  sameProfile,
  crewProfiles,
} from '../../../../classes/impostor/crew/CrewProfile';
import { KIT_DIGIT_FONT, KIT_DISPLAY_FONT } from '../../../../classes/impostor/hud/KitStyle';
import { lobbyUi } from '../../../../classes/impostor/hud/LobbyUi';
import ImpostorSessionController from '../../../../classes/interactable/ImpostorSessionController';
import useTownController from '../../../../hooks/useTownController';
import {
  crewColourCss,
  kitArt,
  kitButtonProps,
  kitChipProps,
  kitColours,
  kitLabel,
  kitMotion,
  kitOverlay,
  kitPanelProps,
  kitScreens,
  kitStampIn,
} from './GraveyardKit';
import CrewPortrait from './CrewPortrait';
import Wardrobe from './Wardrobe';

/** How tall a crewmate stands in the line-up. */
const CREW_HEIGHT = 'clamp(74px, 16vh, 180px)';

/** Room kept above the line-up for the tallest hat, so no hat is cut off. */
const HAT_HEADROOM = '9vh';

/** A slow breath up and down, so the line-up never stands still. */
const crewBob = keyframes`
  from { transform: translateY(0); }
  50% { transform: translateY(-7px); }
  to { transform: translateY(0); }
`;

/** How long this player's choices rest before they are sent to the server, in milliseconds. */
export const PROFILE_SEND_DELAY_MS = 350;

/** A soft light behind a crewmate under the pointer, which also grows a little. */
const crewGlow = {
  'position': 'relative',
  'transition': 'transform 180ms ease',
  '&::before': {
    content: '""',
    position: 'absolute',
    inset: '-14% -30%',
    borderRadius: '50%',
    background:
      'radial-gradient(closest-side, rgba(244, 230, 200, 0.62), ' +
      'rgba(245, 165, 74, 0.26) 58%, rgba(245, 165, 74, 0))',
    opacity: 0,
    transition: 'opacity 180ms ease',
    pointerEvents: 'none',
  },
  '&:hover': { transform: 'scale(1.08)' },
  '&:hover::before': { opacity: 1 },
};

/** The dark glass behind each block of the side panel. */
const wellProps = {
  borderWidth: '2px',
  borderColor: kitColours.glass,
  borderRadius: 'lg',
  bg: 'rgba(12, 10, 26, 0.6)',
  p: 2.5,
};

/** The small heading of each block of the side panel. */
const wellTitleProps = {
  as: 'h3' as const,
  fontFamily: KIT_DISPLAY_FONT,
  fontWeight: 'normal',
  fontSize: '15px',
  color: kitColours.seafoam,
  mb: 2,
};

/**
 * Why the server refused a request, as text. The town controller rejects with the server's
 * message as a plain string, not an Error.
 *
 * @param err what the request was rejected with
 * @returns the reason to show
 */
function refusalReason(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export interface LobbyScreenProps {
  controller: ImpostorSessionController;
}

/**
 * LobbyScreen is the lobby of the ship, opened from the crew counter or the punch clock and closed
 * until then.
 *
 * Responsibilities:
 * - Shows the crew as a line-up of crewmates in their suit colours, with open seats.
 * - Lets this player pick a display name and a suit colour, applied as they type and click.
 * - Shows the match rules, and opens the settings window.
 * - Lets the host start the match, a visitor join, and a player leave.
 */
export default function LobbyScreen({ controller }: LobbyScreenProps): JSX.Element {
  const townController = useTownController();
  const toast = useToast();
  const mainButton = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState<boolean>(lobbyUi.isOpen);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [, setVersion] = useState<number>(0);
  const refresh = useCallback(() => setVersion(version => version + 1), []);

  useEffect(() => lobbyUi.subscribe(() => setIsOpen(lobbyUi.isOpen)), []);
  useEffect(() => crewProfiles.subscribe(refresh), [refresh]);

  useEffect(() => {
    const onUpdate = () => {
      // The lobby belongs to the wait before a match: a match that starts or ends closes it.
      if (controller.status === 'IN_PROGRESS' || controller.status === 'OVER') {
        lobbyUi.close();
      }
      refresh();
    };
    controller.addListener('gameUpdated', onUpdate);
    controller.addListener('playersChange', onUpdate);
    controller.addListener('settingsChange', onUpdate);
    return () => {
      controller.removeListener('gameUpdated', onUpdate);
      controller.removeListener('playersChange', onUpdate);
      controller.removeListener('settingsChange', onUpdate);
    };
  }, [controller, refresh]);

  const [isWardrobeOpen, setWardrobeOpen] = useState(false);

  const ourID = townController.ourPlayer.id;
  const ourUserName = townController.ourPlayer.userName;
  const players = controller.players;
  const hostID = controller.host?.id;
  const { isHost, isPlayer, canStart, maxPlayers, minPlayers, settings } = controller;
  const missing = Math.max(0, minPlayers - players.length);
  const ourProfile = crewProfiles.profileOf(ourID);
  const ourColour = crewColourCss(ourID);

  // Sends this player's choices to the server a moment after they stop changing, so everyone
  // sees them. It also sends them again in a new lobby. The server has the last word: if it
  // refuses (a name that is taken, say), the choice is taken back.
  const sentProfile = useRef<string>();
  const inLobby = isPlayer && controller.status !== 'IN_PROGRESS' && controller.status !== 'OVER';
  const wanted = crewProfiles.ownProfileOf(ourID);
  const isShared = wanted !== undefined && sameProfile(wanted, controller.profiles[ourID]);
  const wantedKey =
    wanted && inLobby && !isShared
      ? `${controller.instanceID}|${wanted.displayName?.trim() ?? ''}|${
          wanted.colour ?? ''
        }|${COSMETIC_SLOTS.map(slot => wanted[slot] ?? '').join('|')}`
      : undefined;
  useEffect(() => {
    if (!inLobby) {
      sentProfile.current = undefined;
    }
    if (!wanted || !wantedKey || sentProfile.current === wantedKey) {
      return undefined;
    }
    const timer = setTimeout(() => {
      sentProfile.current = wantedKey;
      const displayName = wanted.displayName?.trim();
      controller
        .setProfile({
          ...(displayName ? { displayName } : {}),
          ...(wanted.colour !== undefined ? { colour: wanted.colour } : {}),
          ...Object.fromEntries(
            COSMETIC_SLOTS.flatMap(slot => (wanted[slot] ? [[slot, wanted[slot]]] : [])),
          ),
        })
        .catch((err: unknown) => {
          sentProfile.current = undefined;
          crewProfiles.dropOwn(ourID);
          toast({
            title: 'Could not change your suit',
            description: refusalReason(err),
            status: 'error',
          });
        });
    }, PROFILE_SEND_DELAY_MS);
    return () => clearTimeout(timer);
  }, [controller, inLobby, ourID, toast, wanted, wantedKey]);

  /** Runs one request to the server, and shows the server's reason if it says no. */
  const send = async (request: () => Promise<void>, failure: string) => {
    setIsBusy(true);
    try {
      await request();
    } catch (err) {
      toast({ title: failure, description: refusalReason(err), status: 'error' });
    } finally {
      setIsBusy(false);
    }
  };

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Leaves the lobby and goes back to town at once (PR #37 review: the player used to stay in
   * the ship until the match started). If the server refuses, the player stays in the lobby.
   */
  const leaveLobby = async () => {
    await controller.leaveGame();
    lobbyUi.close();
    if (townController.inShipScene) {
      townController.exitShipScene();
    }
  };

  const rules: ReadonlyArray<[string, string]> = [
    ['Tasks per crewmate', `${settings.tasksPerCrewmate}`],
    ['Impostors', settings.impostorCount ? `${settings.impostorCount}` : 'AUTO'],
    ['Kill cooldown', `${settings.killCooldownSec}s`],
    ['Meetings per player', `${settings.emergencyMeetingsPerPlayer}`],
    ['Discussion', `${settings.discussionDurationSec}s`],
    ['Voting', `${settings.votingDurationSec}s`],
  ];

  let statusLine = 'The host can start the shift.';
  if (missing > 0) {
    statusLine = `Waiting for ${missing} more crew to clock in.`;
  } else if (!canStart) {
    statusLine = 'Waiting for the lobby to be ready.';
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => lobbyUi.close()}
      size='full'
      closeOnOverlayClick={false}
      initialFocusRef={mainButton}>
      <ModalOverlay {...kitOverlay} />
      <ModalContent
        bg='transparent'
        boxShadow='none'
        m={0}
        minH='100vh'
        maxW='100vw'
        display='flex'
        alignItems='center'
        justifyContent='center'>
        <ModalBody p={0} flex='none'>
          <Box {...kitPanelProps('lg')} w='90vw' h='90vh' minH='420px' data-testid='lobby-screen'>
            <Flex
              direction='column'
              h='100%'
              gap={3}
              sx={kitMotion(`${kitStampIn} 260ms ease-out`)}>
              <Flex align='center' gap={4} flex='none'>
                <Image src={kitArt('logo.webp')} alt='Graveyard Shift' h='58px' flex='none' />
                <Box flex='1' minW={0}>
                  <Heading
                    as='h1'
                    fontFamily={KIT_DISPLAY_FONT}
                    fontWeight='normal'
                    fontSize='clamp(20px, 3.4vh, 34px)'
                    lineHeight={1.1}
                    color={kitColours.amber}>
                    CLOCK IN
                  </Heading>
                  <HStack spacing={3}>
                    <Text
                      fontFamily={KIT_DIGIT_FONT}
                      fontSize='24px'
                      lineHeight={1}
                      data-testid='lobby-count'>
                      {players.length} / {maxPlayers} CREW ABOARD
                    </Text>
                    <Badge {...kitChipProps(canStart ? 'seafoam' : 'amber')}>
                      {canStart ? 'Ready to start' : 'Waiting for players'}
                    </Badge>
                  </HStack>
                </Box>
                <Button {...kitButtonProps('quiet', 40)} onClick={() => lobbyUi.close()}>
                  Back to ship
                </Button>
              </Flex>

              <Flex flex='1' minH={0} gap={3} direction={{ base: 'column', lg: 'row' }}>
                <Box
                  flex='1'
                  minW={0}
                  minH={0}
                  position='relative'
                  overflow='hidden'
                  borderRadius='xl'
                  borderWidth='2px'
                  borderColor={kitColours.glass}
                  bgImage={
                    'linear-gradient(rgba(27, 23, 48, 0.68), rgba(27, 23, 48, 0.93)), ' +
                    `url(${kitScreens.title})`
                  }
                  bgSize='cover'
                  bgPosition='center'>
                  <SimpleGrid
                    columns={5}
                    spacingX={2}
                    spacingY={2}
                    h='100%'
                    p={3}
                    pt={HAT_HEADROOM}
                    alignItems='end'
                    aria-label='crew in the lobby'>
                    {Array.from({ length: maxPlayers }, (_unused, seat) => {
                      const player = players[seat];
                      if (!player) {
                        return (
                          <VStack key={`seat-${seat}`} spacing={1}>
                            <CrewPortrait colour='transparent' height={CREW_HEIGHT} isEmpty />
                            <Text
                              fontFamily={KIT_DIGIT_FONT}
                              fontSize='19px'
                              lineHeight={1.2}
                              color={kitColours.muted}>
                              OPEN SEAT
                            </Text>
                            <Box h='20px' />
                          </VStack>
                        );
                      }
                      const isUs = player.id === ourID;
                      return (
                        <VStack
                          key={player.id}
                          spacing={1}
                          minW={0}
                          sx={kitMotion(`${kitStampIn} 360ms cubic-bezier(0.2, 1.4, 0.4, 1) both`)}
                          data-testid={`lobby-seat-${player.id}`}>
                          <Box sx={crewGlow}>
                            <Box
                              position='relative'
                              sx={kitMotion(
                                `${crewBob} 2.8s ${seat * 0.27}s ease-in-out infinite`,
                              )}>
                              <CrewPortrait
                                colour={crewColourCss(player.id)}
                                height={CREW_HEIGHT}
                                look={lookOf(crewProfiles.profileOf(player.id))}
                                showPet
                              />
                            </Box>
                          </Box>
                          <Text
                            maxW='100%'
                            noOfLines={1}
                            fontWeight={700}
                            fontSize='clamp(12px, 1.9vh, 17px)'
                            lineHeight={1.2}
                            color={isUs ? kitColours.amber : kitColours.cream}>
                            {crewProfiles.displayNameOf(player.id, player.userName)}
                          </Text>
                          <HStack spacing={1} h='20px'>
                            {player.id === hostID && <Badge {...kitChipProps('amber')}>HOST</Badge>}
                            {isUs && <Badge {...kitChipProps('seafoam')}>YOU</Badge>}
                          </HStack>
                        </VStack>
                      );
                    })}
                  </SimpleGrid>
                </Box>

                <VStack
                  flex='none'
                  w={{ base: '100%', lg: '330px' }}
                  spacing={3}
                  align='stretch'
                  overflowY='auto'>
                  <Box {...wellProps}>
                    <Heading {...wellTitleProps}>YOUR SUIT</Heading>
                    <HStack spacing={3} align='flex-end'>
                      <CrewPortrait
                        colour={ourColour}
                        height='78px'
                        look={lookOf(ourProfile)}
                        headroom
                      />
                      <FormControl>
                        <FormLabel {...kitLabel}>Display name</FormLabel>
                        <Input
                          value={ourProfile.displayName ?? ''}
                          placeholder={ourUserName}
                          maxLength={DISPLAY_NAME_MAX}
                          onChange={event => crewProfiles.setDisplayName(ourID, event.target.value)}
                          bg='rgba(12, 10, 26, 0.55)'
                          borderColor={kitColours.glass}
                          focusBorderColor={kitColours.amber}
                          fontWeight={700}
                          data-testid='lobby-name-input'
                        />
                      </FormControl>
                    </HStack>
                    <Text {...kitLabel} mt={3}>
                      Suit colour
                    </Text>
                    <SimpleGrid columns={5} spacing={2}>
                      {CREW_COLOURS.map((colour, index) => {
                        const css = `#${colour.toString(16).padStart(6, '0')}`;
                        const isPicked = css.toLowerCase() === ourColour.toLowerCase();
                        return (
                          <Button
                            key={colour}
                            variant='unstyled'
                            minW={0}
                            h='32px'
                            borderRadius='full'
                            bg={css}
                            borderWidth='3px'
                            borderColor={isPicked ? kitColours.cream : kitColours.ink}
                            boxShadow={isPicked ? `0 0 0 3px ${kitColours.amber}` : 'none'}
                            transform={isPicked ? 'scale(1.08)' : 'none'}
                            transition='transform 140ms ease, box-shadow 140ms ease'
                            _hover={{ transform: 'scale(1.12)' }}
                            aria-label={`${CREW_COLOUR_NAMES[index]} suit`}
                            aria-pressed={isPicked}
                            onClick={() => crewProfiles.setColour(ourID, index)}
                            data-testid={`lobby-colour-${index}`}
                          />
                        );
                      })}
                    </SimpleGrid>
                    <Button
                      {...kitButtonProps('amber', 40)}
                      w='100%'
                      mt={3}
                      onClick={() => setWardrobeOpen(true)}
                      data-testid='lobby-wardrobe'>
                      Wardrobe
                    </Button>
                    <Wardrobe
                      isOpen={isWardrobeOpen}
                      onClose={() => setWardrobeOpen(false)}
                      playerID={ourID}
                      playerName={crewProfiles.displayNameOf(ourID, ourUserName)}
                    />
                    <Text fontSize='xs' color={kitColours.muted} mt={2}>
                      Everyone sees your name, colour and cosmetics.
                    </Text>
                  </Box>

                  <Box {...wellProps}>
                    <Heading {...wellTitleProps}>MATCH RULES</Heading>
                    <VStack spacing={0} align='stretch'>
                      {rules.map(([label, value]) => (
                        <Flex key={label} justify='space-between' align='baseline'>
                          <Text fontSize='sm' fontWeight={500}>
                            {label}
                          </Text>
                          <Text
                            fontFamily={KIT_DIGIT_FONT}
                            fontSize='20px'
                            lineHeight={1}
                            color={kitColours.amber}>
                            {value}
                          </Text>
                        </Flex>
                      ))}
                    </VStack>
                    <Button
                      {...kitButtonProps('quiet', 36)}
                      w='100%'
                      mt={2}
                      onClick={() => controller.emit('openSettings')}>
                      {isHost ? 'Change the rules' : 'See all rules'}
                    </Button>
                  </Box>
                </VStack>
              </Flex>

              <Flex align='center' gap={4} flex='none'>
                {isPlayer && (
                  <Button
                    {...kitButtonProps('quiet', 44)}
                    isDisabled={isBusy}
                    onClick={() => send(leaveLobby, 'Could not leave the lobby')}
                    data-testid='lobby-leave-btn'>
                    Leave lobby
                  </Button>
                )}
                <Text flex='1' textAlign='center' fontWeight={700} data-testid='lobby-status'>
                  {statusLine}
                </Text>
                {!isPlayer && (
                  <Button
                    ref={mainButton}
                    {...kitButtonProps('amber', 54)}
                    px={2}
                    isDisabled={isBusy || controller.isLobbyFull}
                    onClick={() => send(() => controller.joinGame(), 'Could not join the lobby')}
                    data-testid='lobby-join-btn'>
                    {controller.isLobbyFull ? 'Lobby full' : 'Join the crew'}
                  </Button>
                )}
                {isPlayer && isHost && (
                  <Button
                    ref={mainButton}
                    {...kitButtonProps('amber', 54)}
                    px={2}
                    isDisabled={isBusy || !canStart}
                    onClick={() => send(() => controller.startGame(), 'Could not start the match')}
                    data-testid='lobby-start-btn'>
                    {canStart ? 'Start the shift' : `Need ${missing} more crew`}
                  </Button>
                )}
                {isPlayer && !isHost && (
                  <Text fontFamily={KIT_DIGIT_FONT} fontSize='24px' color={kitColours.seafoam}>
                    WAITING FOR THE HOST
                  </Text>
                )}
              </Flex>
              {/* AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
                  The CC BY 4.0 licence asks for credit where players can see it. */}
              <Text
                fontSize='xs'
                color={kitColours.muted}
                textAlign='center'
                mt={2}
                data-testid='lobby-sound-credits'>
                Sound effects by vinish.dev (CC BY 4.0), Kenney (CC0) and earshot (MIT). Full
                credits in assets/audio/CREDITS.md.
              </Text>
            </Flex>
          </Box>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}
