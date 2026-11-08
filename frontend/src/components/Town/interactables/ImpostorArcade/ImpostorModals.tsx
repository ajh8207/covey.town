import React, { useEffect, useState } from 'react';
import ImpostorSessionController from '../../../../classes/interactable/ImpostorSessionController';
import useTownController from '../../../../hooks/useTownController';
import { isImpostorArea } from '../../../../types/TypeUtils';
import EjectReveal from './EjectReveal';
import GameOverModal from './GameOverModal';
import HostSettingsModal from './HostSettingsModal';
import MeetingModal from './MeetingModal';
import RoleRevealModal from './RoleRevealModal';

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
  const [controller, setController] = useState<ImpostorSessionController | undefined>(() => {
    const area = townController.gameAreas.find(a => isImpostorArea(a.toInteractableAreaModel()));
    return area as ImpostorSessionController | undefined;
  });

  useEffect(() => {
    const updateController = () => {
      const area = townController.gameAreas.find(a => isImpostorArea(a.toInteractableAreaModel()));
      setController(area as ImpostorSessionController | undefined);
    };

    townController.addListener('interactableAreasChanged', updateController);
    return () => {
      townController.removeListener('interactableAreasChanged', updateController);
    };
  }, [townController]);

  if (!controller) {
    return <></>;
  }

  const handleReturnToLobby = async () => {
    if (!townController.inShipScene) {
      townController.launchShipScene();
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
      <EjectReveal controller={controller} />
      <GameOverModal
        controller={controller}
        onReturnToLobby={handleReturnToLobby}
        onExitToTown={handleExitToTown}
      />
      <HostSettingsModal controller={controller} />
    </>
  );
}
