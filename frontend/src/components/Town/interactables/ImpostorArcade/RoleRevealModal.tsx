import {
  Heading,
  Modal,
  ModalBody,
  ModalContent,
  ModalOverlay,
  Text,
  VStack,
} from '@chakra-ui/react';
import React, { useCallback, useContext, useEffect, useState } from 'react';
import ImpostorSessionController from '../../../../classes/interactable/ImpostorSessionController';
import PlayerController from '../../../../classes/PlayerController';
import TownControllerContext from '../../../../contexts/TownControllerContext';
import { crewProfiles } from '../../../../classes/impostor/crew/CrewProfile';
import { KIT_DISPLAY_FONT } from '../../../../classes/impostor/hud/KitStyle';
import {
  NAME_TAG_CREW_COLOUR,
  NAME_TAG_IMPOSTOR_COLOUR,
} from '../../../../classes/impostor/crew/NameTag';
import { ImpostorRole } from '../../../../types/CoveyTownSocket';
import CrewLineup, { CrewLineupMember, NAME_OUTLINE, ourIDIn } from './CrewLineup';
import {
  kitColours,
  KIT_EXTRUDE,
  kitScreens,
  kitStampIn,
  kitMotion,
  kitScreenProps,
  kitStageBottom,
} from './GraveyardKit';

export const ROLE_REVEAL_DURATION_MS = 4000;

export interface RoleRevealModalProps {
  controller: ImpostorSessionController;
  isOpen?: boolean;
  onClose?: () => void;
  autoDismissMs?: number;
}

/**
 * RoleRevealModal displays an Among Us inspired secret role reveal card
 * at the start of an Impostor match.
 *
 * Responsibilities:
 * - Displays "SHHHHH!" intro header with themed colors based on role.
 * - For Crewmates: Displays cyan CREWMATE badge, impostor count warning, and victory objective.
 * - For Impostors: Displays red IMPOSTOR badge, fellow teammate roster, and elimination objective.
 * - Stands the crew on the poster (CrewLineup): this player in the middle and biggest, each in
 *   their suit colour with their name above; an Impostor sees only the Impostors, names in red.
 * - Displays for a constant duration (no skip button, no countdown) like Among Us for all players.
 */
export default function RoleRevealModal({
  controller,
  isOpen: controlledIsOpen,
  onClose: controlledOnClose,
  autoDismissMs = ROLE_REVEAL_DURATION_MS,
}: RoleRevealModalProps): JSX.Element {
  const townController = useContext(TownControllerContext);
  const [role, setRole] = useState<ImpostorRole | undefined>(controller.myRole);
  const [teammates, setTeammates] = useState<PlayerController[]>(controller.impostorTeammates);
  const [internalIsOpen, setInternalIsOpen] = useState<boolean>(false);
  const [dismissedForGameId, setDismissedForGameId] = useState<string | undefined>(undefined);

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
    const onRoleChanged = (newRole: ImpostorRole | undefined) => {
      setRole(newRole);
      setTeammates(controller.impostorTeammates);
      if (newRole && controller.status === 'IN_PROGRESS') {
        const gameId = controller.instanceID;
        if (gameId && gameId !== dismissedForGameId) {
          setInternalIsOpen(true);
        }
      }
    };

    const onGameUpdated = () => {
      setRole(controller.myRole);
      setTeammates(controller.impostorTeammates);
      if (controller.status === 'IN_PROGRESS' && controller.myRole) {
        const gameId = controller.instanceID;
        if (gameId && gameId !== dismissedForGameId) {
          setInternalIsOpen(true);
        }
      } else if (controller.status !== 'IN_PROGRESS') {
        setInternalIsOpen(false);
        if (controller.status === 'WAITING_FOR_PLAYERS') {
          setDismissedForGameId(undefined);
        }
      }
    };

    controller.addListener('roleChanged', onRoleChanged);
    controller.addListener('gameUpdated', onGameUpdated);

    // Initial check
    if (controller.status === 'IN_PROGRESS' && controller.myRole) {
      const gameId = controller.instanceID;
      if (gameId && gameId !== dismissedForGameId) {
        setInternalIsOpen(true);
      }
    }

    return () => {
      controller.removeListener('roleChanged', onRoleChanged);
      controller.removeListener('gameUpdated', onGameUpdated);
    };
  }, [controller, dismissedForGameId]);

  const handleClose = useCallback(() => {
    setInternalIsOpen(false);
    townController?.unPause();
    if (controller.instanceID) {
      setDismissedForGameId(controller.instanceID);
    }
    if (controlledOnClose) {
      controlledOnClose();
    }
  }, [controller.instanceID, controlledOnClose, townController]);

  useEffect(() => {
    if (!showModal) {
      return;
    }

    if (autoDismissMs <= 0) {
      return;
    }

    const timer = setTimeout(() => {
      handleClose();
    }, autoDismissMs);

    return () => clearTimeout(timer);
  }, [showModal, autoDismissMs, handleClose]);

  const isImpostor = role === 'Impostor';
  const themeColor = isImpostor ? kitColours.coral : kitColours.seafoam;
  const roleTitle = isImpostor ? 'IMPOSTOR' : 'CREWMATE';
  // Where the podium's top sits in each painting, from the art kit's screens.json.
  const stageBottom = isImpostor ? kitStageBottom(0.853, 1) : kitStageBottom(0.769, 6336 / 2688);

  const configuredImpostors = controller.settings.impostorCount;
  const impostorCount =
    typeof configuredImpostors === 'number' && configuredImpostors > 0
      ? configuredImpostors
      : controller.players.length >= 7
      ? 2
      : 1;
  const ourID = ourIDIn(townController);
  const posterOf = (players: ReadonlyArray<PlayerController>): CrewLineupMember[] =>
    players.map(each => ({
      id: each.id,
      name: crewProfiles.displayNameOf(each.id, each.userName),
    }));
  // A Crewmate sees the whole crew; an Impostor sees themselves and their fellow Impostors.
  const poster = isImpostor
    ? posterOf([...controller.players.filter(each => each.id === ourID), ...teammates])
    : posterOf(controller.players);

  return (
    <Modal isOpen={showModal} onClose={handleClose} size='full' closeOnOverlayClick={false}>
      <ModalOverlay bg={kitColours.night} />
      <ModalContent
        {...kitScreenProps(isImpostor ? kitScreens.revealImpostor : kitScreens.revealCrew)}>
        <ModalBody p={0} position='relative' h='100vh'>
          <VStack spacing='0.8vh' pt='5vh' px={4} position='relative' zIndex={1}>
            <Heading
              as='h3'
              fontFamily={KIT_DISPLAY_FONT}
              fontWeight='normal'
              fontSize='clamp(16px, 2.8vh, 28px)'
              letterSpacing='0.32em'
              color={kitColours.cream}
              textShadow={KIT_EXTRUDE}>
              SHHHHH!
            </Heading>

            <Heading
              as='h1'
              fontFamily={KIT_DISPLAY_FONT}
              fontWeight='normal'
              fontSize='clamp(44px, 11vh, 118px)'
              lineHeight={1.05}
              color={themeColor}
              textShadow={KIT_EXTRUDE}
              sx={kitMotion(`${kitStampIn} 420ms cubic-bezier(0.2, 1.4, 0.4, 1) both`)}
              data-testid='role-reveal-title'>
              {roleTitle}
            </Heading>

            {isImpostor ? (
              <VStack spacing='0.5vh' maxW='2xl'>
                {teammates.length > 0 ? (
                  <Text fontSize='clamp(15px, 2.3vh, 22px)' fontWeight={700}>
                    {teammates.length > 1
                      ? 'Your fellow Impostors stand beside you.'
                      : 'Your fellow Impostor stands beside you.'}
                  </Text>
                ) : (
                  <Text fontSize='clamp(15px, 2.3vh, 22px)' fontWeight={700}>
                    You are the solo Impostor.
                  </Text>
                )}
                <Text fontSize='clamp(13px, 1.8vh, 17px)'>
                  Sabotage ship systems and eliminate Crewmates without getting caught.
                </Text>
              </VStack>
            ) : (
              <VStack spacing='0.5vh' maxW='2xl'>
                <Text
                  fontSize='clamp(15px, 2.3vh, 22px)'
                  fontWeight={700}
                  data-testid='role-reveal-impostor-count'>
                  {impostorCount === 1 ? 'There is ' : 'There are '}
                  <Text
                    as='span'
                    fontFamily={KIT_DISPLAY_FONT}
                    fontWeight='normal'
                    fontSize='1.35em'
                    lineHeight={1}
                    color={kitColours.coral}
                    textShadow={NAME_OUTLINE}>
                    {impostorCount}
                  </Text>
                  {impostorCount === 1 ? ' Impostor among us.' : ' Impostors among us.'}
                </Text>
                <Text fontSize='clamp(13px, 1.8vh, 17px)'>
                  Complete all assigned tasks or identify and vote out the Impostors to win!
                </Text>
              </VStack>
            )}
          </VStack>
          <CrewLineup
            crew={poster}
            ourID={ourID}
            nameColour={isImpostor ? NAME_TAG_IMPOSTOR_COLOUR : NAME_TAG_CREW_COLOUR}
            bottom={stageBottom}
          />
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}
