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
import React, { useCallback, useContext, useEffect, useState } from 'react';
import ImpostorSessionController from '../../../../classes/interactable/ImpostorSessionController';
import PlayerController from '../../../../classes/PlayerController';
import TownControllerContext from '../../../../contexts/TownControllerContext';
import { ImpostorRole } from '../../../../types/CoveyTownSocket';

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
  const themeColor = isImpostor ? 'red' : 'cyan';
  const roleTitle = isImpostor ? 'IMPOSTOR' : 'CREWMATE';
  const modalGlow = isImpostor
    ? '0 0 35px rgba(239, 68, 68, 0.45)'
    : '0 0 35px rgba(6, 182, 212, 0.45)';

  const configuredImpostors = controller.settings.impostorCount;
  const impostorCount =
    typeof configuredImpostors === 'number' && configuredImpostors > 0
      ? configuredImpostors
      : controller.players.length >= 7
      ? 2
      : 1;
  const impostorWarning =
    impostorCount === 1
      ? 'There is 1 Impostor among us.'
      : `There are ${impostorCount} Impostors among us.`;

  return (
    <Modal
      isOpen={showModal}
      onClose={handleClose}
      isCentered
      size='xl'
      closeOnOverlayClick={false}>
      <ModalOverlay bg='blackAlpha.800' backdropFilter='blur(6px)' />
      <ModalContent
        bg='gray.900'
        color='white'
        borderWidth='3px'
        borderColor={`${themeColor}.500`}
        borderRadius='xl'
        p={4}
        boxShadow={modalGlow}
        textAlign='center'>
        <ModalBody py={6}>
          <VStack spacing={5}>
            <Heading
              as='h3'
              size='sm'
              letterSpacing='widest'
              color='red.400'
              textTransform='uppercase'>
              SHHHHH!
            </Heading>

            <Heading
              as='h1'
              size='2xl'
              fontWeight='extrabold'
              letterSpacing='wider'
              color={`${themeColor}.400`}
              data-testid='role-reveal-title'>
              {roleTitle}
            </Heading>

            {isImpostor ? (
              <VStack spacing={3} maxW='md'>
                {teammates.length > 0 ? (
                  <HStack justify='center' spacing={2} wrap='wrap'>
                    <Text fontSize='lg' color='gray.200'>
                      Fellow Impostor{teammates.length > 1 ? 's' : ''}:
                    </Text>
                    {teammates.map(t => (
                      <Badge key={t.id} colorScheme='red' fontSize='md' px={2} py={0.5}>
                        {t.userName}
                      </Badge>
                    ))}
                  </HStack>
                ) : (
                  <Text fontSize='lg' color='gray.200'>
                    You are the solo Impostor.
                  </Text>
                )}
                <Text fontSize='sm' color='gray.400'>
                  Sabotage ship systems and eliminate Crewmates without getting caught.
                </Text>
              </VStack>
            ) : (
              <VStack spacing={3} maxW='md'>
                <Text fontSize='lg' color='gray.200' data-testid='role-reveal-impostor-count'>
                  {impostorWarning}
                </Text>
                <Text fontSize='sm' color='gray.400'>
                  Complete all assigned tasks or identify and vote out the Impostors to win!
                </Text>
              </VStack>
            )}
          </VStack>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}
