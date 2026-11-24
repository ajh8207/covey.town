import React, { useEffect, useState } from 'react';
import ImpostorSessionController from '../../../../classes/interactable/ImpostorSessionController';
import TownController from '../../../../classes/TownController';
import useTownController from '../../../../hooks/useTownController';
import { crewProfiles } from '../../../../classes/impostor/crew/CrewProfile';
import { isImpostorArea } from '../../../../types/TypeUtils';
import EjectReveal from './EjectReveal';
import GameOverModal from './GameOverModal';
import HostSettingsModal from './HostSettingsModal';
import LobbyScreen from './LobbyScreen';
import MeetingModal from './MeetingModal';
import MeetingSplash from './MeetingSplash';
import RoleRevealModal from './RoleRevealModal';

function findActiveImpostorController(
  townController: TownController,
): ImpostorSessionController | undefined {
  const impostorAreas = townController.gameAreas.filter(a =>
    isImpostorArea(a.toInteractableAreaModel()),
  ) as ImpostorSessionController[];
  const joinedArea = impostorAreas.find(a => a.isPlayer);
  if (joinedArea) {
    return joinedArea;
  }
  if (townController.activeSessionController) {
    return townController.activeSessionController;
  }
  return impostorAreas[0];
}

/**
 * Global ImpostorModals component rendered at the town level.
 *
 * Mounts RoleRevealModal, MeetingModal, EjectReveal, GameOverModal and HostSettingsModal
 * for any active Impostor arcade session in the town so that players inside the Phaser
 * ship scene or in town receive role reveal, meeting and game-over overlays directly
 * over the game canvas.
 */
export default function ImpostorModals(): JSX.Element {
  const townController = useTownController();
  const [controller, setController] = useState<ImpostorSessionController | undefined>(() =>
    findActiveImpostorController(townController),
  );

  useEffect(() => {
    const updateController = () => {
      setController(findActiveImpostorController(townController));
    };

    townController.addListener('interactableAreasChanged', updateController);
    townController.addListener('launchImpostorShip', updateController);
    townController.addListener('exitImpostorShip', updateController);
    return () => {
      townController.removeListener('interactableAreasChanged', updateController);
      townController.removeListener('launchImpostorShip', updateController);
      townController.removeListener('exitImpostorShip', updateController);
    };
  }, [townController]);

  // Every player's chosen name and suit colour comes in the public game state. Mirroring it
  // here, where the controller is always known, lets the ship and every screen show the same.
  useEffect(() => {
    if (!controller) {
      return undefined;
    }
    const mirror = () => crewProfiles.applyShared(controller.profiles);
    mirror();
    controller.addListener('gameUpdated', mirror);
    controller.addListener('profilesChanged', mirror);
    return () => {
      controller.removeListener('gameUpdated', mirror);
      controller.removeListener('profilesChanged', mirror);
    };
  }, [controller]);

  if (!controller) {
    return <></>;
  }

  const handleReturnToLobby = async () => {
    if (!townController.inShipScene) {
      townController.launchShipScene(controller);
    }
    townController.unPause();
    try {
      await controller.joinGame();
    } catch {
      townController.exitShipScene();
    }
  };

  const handleExitToTown = async () => {
    townController.exitShipScene();
    townController.unPause();
    try {
      await controller.leaveGame();
    } catch {
      // ignore
    }
  };

  return (
    <>
      <RoleRevealModal controller={controller} />
      <MeetingModal controller={controller} />
      <MeetingSplash controller={controller} />
      <EjectReveal controller={controller} />
      <GameOverModal
        controller={controller}
        onReturnToLobby={handleReturnToLobby}
        onExitToTown={handleExitToTown}
      />
      <LobbyScreen controller={controller} />
      <HostSettingsModal controller={controller} />
    </>
  );
}
