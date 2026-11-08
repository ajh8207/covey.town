import {
  Badge,
  Button,
  FormControl,
  FormHelperText,
  FormLabel,
  HStack,
  Input,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Select,
  SimpleGrid,
  Text,
  useToast,
  VStack,
} from '@chakra-ui/react';
import React, { useCallback, useEffect, useState } from 'react';
import ImpostorSessionController, {
  defaultImpostorSettings,
} from '../../../../classes/interactable/ImpostorSessionController';
import useTownController from '../../../../hooks/useTownController';
import { ImpostorGameSettings } from '../../../../types/CoveyTownSocket';

export interface HostSettingsModalProps {
  controller: ImpostorSessionController;
  isOpen?: boolean;
  onClose?: () => void;
}

/**
 * HostSettingsModal provides a configurable settings panel in the lobby.
 *
 * Responsibilities:
 * - Hosts can customize tasks per crewmate, impostor count, cooldowns, and meeting timers.
 * - Non-host participants view active match settings in read-only mode.
 * - Validates input values before sending the UpdateSettings command to the server.
 * - Pauses town movement input while open to prevent character drift during input.
 */
export default function HostSettingsModal({
  controller,
  isOpen: controlledIsOpen,
  onClose: controlledOnClose,
}: HostSettingsModalProps): JSX.Element {
  const townController = useTownController();
  const toast = useToast();

  const [internalIsOpen, setInternalIsOpen] = useState<boolean>(false);
  const isOpen = controlledIsOpen !== undefined ? controlledIsOpen : internalIsOpen;

  const [settings, setSettings] = useState<ImpostorGameSettings>(controller.settings);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isHost, setIsHost] = useState<boolean>(controller.isHost);

  const closeModal = useCallback(() => {
    controller.emit('closeSettings');
    if (controlledOnClose) {
      controlledOnClose();
    } else {
      setInternalIsOpen(false);
    }
  }, [controller, controlledOnClose]);

  useEffect(() => {
    const onOpen = () => {
      setSettings(controller.settings);
      setIsHost(controller.isHost);
      setInternalIsOpen(true);
    };
    const onSettingsChange = (newSettings: ImpostorGameSettings) => {
      setSettings(newSettings);
    };
    const onGameUpdated = () => {
      setIsHost(controller.isHost);
      if (controller.status === 'IN_PROGRESS') {
        closeModal();
      }
    };

    controller.addListener('openSettings', onOpen);
    controller.addListener('settingsChange', onSettingsChange);
    controller.addListener('gameUpdated', onGameUpdated);
    return () => {
      controller.removeListener('openSettings', onOpen);
      controller.removeListener('settingsChange', onSettingsChange);
      controller.removeListener('gameUpdated', onGameUpdated);
    };
  }, [controller, closeModal]);

  useEffect(() => {
    if (isOpen) {
      townController.pause();
      return () => {
        townController.unPause();
      };
    }
    townController.unPause();
    return undefined;
  }, [townController, isOpen]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await controller.updateSettings({
        tasksPerCrewmate: Number(settings.tasksPerCrewmate),
        impostorCount: settings.impostorCount ? Number(settings.impostorCount) : null,
        killCooldownSec: Number(settings.killCooldownSec),
        sabotageCooldownSec: Number(settings.sabotageCooldownSec),
        emergencyMeetingsPerPlayer: Number(settings.emergencyMeetingsPerPlayer),
        discussionDurationSec: Number(settings.discussionDurationSec),
        votingDurationSec: Number(settings.votingDurationSec),
        resultsDurationSec: Number(settings.resultsDurationSec),
      });
      toast({
        title: 'Settings Updated',
        description: 'Lobby match settings have been saved.',
        status: 'success',
        duration: 3000,
        isClosable: true,
      });
      closeModal();
    } catch (err) {
      toast({
        title: 'Error Updating Settings',
        description: (err as Error).message,
        status: 'error',
        duration: 4000,
        isClosable: true,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setSettings({ ...defaultImpostorSettings });
  };

  return (
    <Modal isOpen={isOpen} onClose={closeModal} size='xl' isCentered>
      <ModalOverlay bg='blackAlpha.700' backdropFilter='blur(4px)' />
      <ModalContent bg='gray.900' color='white' borderColor='blue.600' borderWidth='2px'>
        <ModalHeader borderBottomWidth='1px' borderColor='gray.700'>
          <HStack justify='space-between' pr={8}>
            <Text fontSize='xl' fontWeight='bold' color='blue.300'>
              ⚙️ Lobby Match Settings
            </Text>
            {isHost ? (
              <Badge colorScheme='green' px={2} py={1}>
                HOST (EDITABLE)
              </Badge>
            ) : (
              <Badge colorScheme='yellow' px={2} py={1}>
                READ-ONLY
              </Badge>
            )}
          </HStack>
        </ModalHeader>
        <ModalCloseButton />

        <ModalBody py={5}>
          <VStack spacing={4} align='stretch'>
            {!isHost && (
              <Text fontSize='sm' color='yellow.300' bg='yellow.900' p={2} borderRadius='md'>
                Only the host can modify match settings. These are the active rules for this match.
              </Text>
            )}

            <SimpleGrid columns={2} spacing={4}>
              <FormControl isDisabled={!isHost}>
                <FormLabel fontSize='sm' color='gray.300'>
                  Tasks Per Crewmate
                </FormLabel>
                <Input
                  type='number'
                  min={1}
                  max={10}
                  value={settings.tasksPerCrewmate}
                  onChange={e =>
                    setSettings(prev => ({
                      ...prev,
                      tasksPerCrewmate: Math.max(1, parseInt(e.target.value, 10) || 1),
                    }))
                  }
                  bg='gray.800'
                  borderColor='gray.600'
                />
                <FormHelperText color='gray.400' fontSize='xs'>
                  Total tasks = crewmates × tasks
                </FormHelperText>
              </FormControl>

              <FormControl isDisabled={!isHost}>
                <FormLabel fontSize='sm' color='gray.300'>
                  Impostors Count
                </FormLabel>
                <Select
                  value={settings.impostorCount ?? 'auto'}
                  onChange={e =>
                    setSettings(prev => ({
                      ...prev,
                      impostorCount:
                        e.target.value === 'auto' ? undefined : parseInt(e.target.value, 10),
                    }))
                  }
                  bg='gray.800'
                  borderColor='gray.600'>
                  <option value='auto'>Auto (1 for 4-6, 2 for 7-10)</option>
                  <option value='1'>1 Impostor</option>
                  <option value='2'>2 Impostors</option>
                </Select>
                <FormHelperText color='gray.400' fontSize='xs'>
                  Override team partition
                </FormHelperText>
              </FormControl>

              <FormControl isDisabled={!isHost}>
                <FormLabel fontSize='sm' color='gray.300'>
                  Kill Cooldown (sec)
                </FormLabel>
                <Input
                  type='number'
                  min={5}
                  max={60}
                  value={settings.killCooldownSec}
                  onChange={e =>
                    setSettings(prev => ({
                      ...prev,
                      killCooldownSec: Math.max(0, parseInt(e.target.value, 10) || 0),
                    }))
                  }
                  bg='gray.800'
                  borderColor='gray.600'
                />
              </FormControl>

              <FormControl isDisabled={!isHost}>
                <FormLabel fontSize='sm' color='gray.300'>
                  Sabotage Cooldown (sec)
                </FormLabel>
                <Input
                  type='number'
                  min={10}
                  max={60}
                  value={settings.sabotageCooldownSec}
                  onChange={e =>
                    setSettings(prev => ({
                      ...prev,
                      sabotageCooldownSec: Math.max(0, parseInt(e.target.value, 10) || 0),
                    }))
                  }
                  bg='gray.800'
                  borderColor='gray.600'
                />
              </FormControl>

              <FormControl isDisabled={!isHost}>
                <FormLabel fontSize='sm' color='gray.300'>
                  Emergency Meetings / Player
                </FormLabel>
                <Input
                  type='number'
                  min={0}
                  max={5}
                  value={settings.emergencyMeetingsPerPlayer}
                  onChange={e =>
                    setSettings(prev => ({
                      ...prev,
                      emergencyMeetingsPerPlayer: Math.max(0, parseInt(e.target.value, 10) || 0),
                    }))
                  }
                  bg='gray.800'
                  borderColor='gray.600'
                />
              </FormControl>

              <FormControl isDisabled={!isHost}>
                <FormLabel fontSize='sm' color='gray.300'>
                  Voting Duration (sec)
                </FormLabel>
                <Input
                  type='number'
                  min={10}
                  max={120}
                  value={settings.votingDurationSec}
                  onChange={e =>
                    setSettings(prev => ({
                      ...prev,
                      votingDurationSec: Math.max(1, parseInt(e.target.value, 10) || 1),
                    }))
                  }
                  bg='gray.800'
                  borderColor='gray.600'
                />
              </FormControl>

              <FormControl isDisabled={!isHost}>
                <FormLabel fontSize='sm' color='gray.300'>
                  Discussion Duration (sec)
                </FormLabel>
                <Input
                  type='number'
                  min={0}
                  max={120}
                  value={settings.discussionDurationSec}
                  onChange={e =>
                    setSettings(prev => ({
                      ...prev,
                      discussionDurationSec: Math.max(
                        0,
                        Math.min(120, parseInt(e.target.value, 10) || 0),
                      ),
                    }))
                  }
                  bg='gray.800'
                  borderColor='gray.600'
                />
              </FormControl>

              <FormControl isDisabled={!isHost}>
                <FormLabel fontSize='sm' color='gray.300'>
                  Results Reveal (sec)
                </FormLabel>
                <Input
                  type='number'
                  min={5}
                  max={30}
                  value={settings.resultsDurationSec}
                  onChange={e =>
                    setSettings(prev => ({
                      ...prev,
                      resultsDurationSec: Math.max(
                        5,
                        Math.min(30, parseInt(e.target.value, 10) || 5),
                      ),
                    }))
                  }
                  bg='gray.800'
                  borderColor='gray.600'
                />
              </FormControl>
            </SimpleGrid>
          </VStack>
        </ModalBody>

        <ModalFooter borderTopWidth='1px' borderColor='gray.700'>
          <HStack spacing={3}>
            {isHost && (
              <>
                <Button
                  variant='outline'
                  colorScheme='gray'
                  size='sm'
                  onClick={handleResetDefaults}>
                  Reset Defaults
                </Button>
                <Button
                  colorScheme='blue'
                  size='sm'
                  onClick={handleSave}
                  isLoading={isSaving}
                  loadingText='Saving'>
                  Save Settings
                </Button>
              </>
            )}
            <Button variant='ghost' size='sm' onClick={closeModal}>
              {isHost ? 'Cancel' : 'Close'}
            </Button>
          </HStack>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
