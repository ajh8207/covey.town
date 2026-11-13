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
import {
  kitColours,
  kitField,
  kitLabel,
  kitOverlay,
  kitTitle,
  kitButtonProps,
  kitChipProps,
  kitPanelProps,
  KitStepper,
} from './GraveyardKit';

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

  /** Moves one number setting by a step, kept within the limits of its box. */
  const stepSetting = (
    key: keyof ImpostorGameSettings,
    change: number,
    lowest: number,
    highest: number,
  ) =>
    setSettings(prev => ({
      ...prev,
      [key]: Math.min(highest, Math.max(lowest, Number(prev[key]) + change)),
    }));

  const handleResetDefaults = () => {
    setSettings({ ...defaultImpostorSettings });
  };

  return (
    <Modal isOpen={isOpen} onClose={closeModal} size='xl' isCentered>
      <ModalOverlay {...kitOverlay} />
      <ModalContent {...kitPanelProps('lg')} maxW='780px'>
        <ModalHeader py={2} px={3}>
          <HStack justify='space-between' pr={8}>
            <Text {...kitTitle}>⚙️ Lobby Match Settings</Text>
            {isHost ? (
              <Badge {...kitChipProps('seafoam')}>HOST (EDITABLE)</Badge>
            ) : (
              <Badge {...kitChipProps('amber')}>READ-ONLY</Badge>
            )}
          </HStack>
        </ModalHeader>
        <ModalCloseButton />

        <ModalBody py={1} px={3}>
          <VStack spacing={4} align='stretch'>
            {!isHost && (
              <Text
                fontSize='sm'
                color={kitColours.amber}
                bg='rgba(245, 165, 74, 0.12)'
                p={2}
                borderRadius='md'>
                Only the host can modify match settings. These are the active rules for this match.
              </Text>
            )}

            <SimpleGrid columns={2} spacing={4}>
              <FormControl isDisabled={!isHost}>
                <FormLabel {...kitLabel}>Tasks Per Crewmate</FormLabel>
                <KitStepper
                  label='task count'
                  isDisabled={!isHost}
                  onStep={direction => stepSetting('tasksPerCrewmate', direction * 1, 1, 10)}>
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
                    {...kitField}
                    borderColor={kitColours.glass}
                  />
                </KitStepper>
                <FormHelperText color={kitColours.muted} fontSize='xs'>
                  Total tasks = crewmates × tasks
                </FormHelperText>
              </FormControl>

              <FormControl isDisabled={!isHost}>
                <FormLabel {...kitLabel}>Impostors Count</FormLabel>
                <Select
                  value={settings.impostorCount ?? 'auto'}
                  onChange={e =>
                    setSettings(prev => ({
                      ...prev,
                      impostorCount:
                        e.target.value === 'auto' ? undefined : parseInt(e.target.value, 10),
                    }))
                  }
                  {...kitField}
                  borderColor={kitColours.glass}>
                  <option value='auto'>Auto (1 for 4-6, 2 for 7-10)</option>
                  <option value='1'>1 Impostor</option>
                  <option value='2'>2 Impostors</option>
                </Select>
                <FormHelperText color={kitColours.muted} fontSize='xs'>
                  Override team partition
                </FormHelperText>
              </FormControl>

              <FormControl isDisabled={!isHost}>
                <FormLabel {...kitLabel}>Kill Cooldown (sec)</FormLabel>
                <KitStepper
                  label='kill wait'
                  isDisabled={!isHost}
                  onStep={direction => stepSetting('killCooldownSec', direction * 5, 5, 60)}>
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
                    {...kitField}
                    borderColor={kitColours.glass}
                  />
                </KitStepper>
              </FormControl>

              <FormControl isDisabled={!isHost}>
                <FormLabel {...kitLabel}>Sabotage Cooldown (sec)</FormLabel>
                <KitStepper
                  label='sabotage wait'
                  isDisabled={!isHost}
                  onStep={direction => stepSetting('sabotageCooldownSec', direction * 5, 10, 60)}>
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
                    {...kitField}
                    borderColor={kitColours.glass}
                  />
                </KitStepper>
              </FormControl>

              <FormControl isDisabled={!isHost}>
                <FormLabel {...kitLabel}>Emergency Meetings / Player</FormLabel>
                <KitStepper
                  label='meeting count'
                  isDisabled={!isHost}
                  onStep={direction =>
                    stepSetting('emergencyMeetingsPerPlayer', direction * 1, 0, 5)
                  }>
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
                    {...kitField}
                    borderColor={kitColours.glass}
                  />
                </KitStepper>
              </FormControl>

              <FormControl isDisabled={!isHost}>
                <FormLabel {...kitLabel}>Voting Duration (sec)</FormLabel>
                <KitStepper
                  label='voting time'
                  isDisabled={!isHost}
                  onStep={direction => stepSetting('votingDurationSec', direction * 5, 10, 120)}>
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
                    {...kitField}
                    borderColor={kitColours.glass}
                  />
                </KitStepper>
              </FormControl>

              <FormControl isDisabled={!isHost}>
                <FormLabel {...kitLabel}>Discussion Duration (sec)</FormLabel>
                <KitStepper
                  label='discussion time'
                  isDisabled={!isHost}
                  onStep={direction => stepSetting('discussionDurationSec', direction * 5, 0, 120)}>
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
                    {...kitField}
                    borderColor={kitColours.glass}
                  />
                </KitStepper>
              </FormControl>

              <FormControl isDisabled={!isHost}>
                <FormLabel {...kitLabel}>Results Reveal (sec)</FormLabel>
                <KitStepper
                  label='results time'
                  isDisabled={!isHost}
                  onStep={direction => stepSetting('resultsDurationSec', direction * 5, 5, 30)}>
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
                    {...kitField}
                    borderColor={kitColours.glass}
                  />
                </KitStepper>
              </FormControl>
            </SimpleGrid>
          </VStack>
        </ModalBody>

        <ModalFooter py={2} px={3}>
          <HStack spacing={3}>
            {isHost && (
              <>
                <Button {...kitButtonProps('quiet', 40)} onClick={handleResetDefaults}>
                  Reset Defaults
                </Button>
                <Button
                  {...kitButtonProps('amber', 40)}
                  px={1}
                  onClick={handleSave}
                  isLoading={isSaving}
                  loadingText='Saving'>
                  Save Settings
                </Button>
              </>
            )}
            <Button {...kitButtonProps('quiet', 40)} onClick={closeModal}>
              {isHost ? 'Cancel' : 'Close'}
            </Button>
          </HStack>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
