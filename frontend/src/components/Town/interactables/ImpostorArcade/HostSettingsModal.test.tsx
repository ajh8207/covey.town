import { ChakraProvider } from '@chakra-ui/react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { mock } from 'jest-mock-extended';
import { nanoid } from 'nanoid';
import React from 'react';
import ImpostorSessionController, {
  defaultImpostorSettings,
} from '../../../../classes/interactable/ImpostorSessionController';
import PlayerController from '../../../../classes/PlayerController';
import TownController from '../../../../classes/TownController';
import TownControllerContext from '../../../../contexts/TownControllerContext';
import {
  GameArea,
  GameStatus,
  ImpostorGameSettings,
  ImpostorGameState,
} from '../../../../types/CoveyTownSocket';
import HostSettingsModal from './HostSettingsModal';

class MockHostSessionController extends ImpostorSessionController {
  public mockPlayers: PlayerController[] = [];

  public mockStatus: GameStatus = 'WAITING_FOR_PLAYERS';

  public mockIsHost = true;

  public mockSettings: ImpostorGameSettings = { ...defaultImpostorSettings };

  public updateSettingsSpy = jest.fn().mockResolvedValue(undefined);

  public constructor(mockTownController: TownController) {
    const mockModel: GameArea<ImpostorGameState> = {
      id: nanoid(),
      occupants: [],
      history: [],
      type: 'ImpostorArcade',
      game: undefined,
    };
    super(mockModel.id, mockModel, mockTownController);
  }

  get players(): PlayerController[] {
    return this.mockPlayers;
  }

  get status(): GameStatus {
    return this.mockStatus;
  }

  get isHost(): boolean {
    return this.mockIsHost;
  }

  get settings(): ImpostorGameSettings {
    return this.mockSettings;
  }

  public async updateSettings(settings: Partial<ImpostorGameSettings>): Promise<void> {
    return this.updateSettingsSpy(settings);
  }
}

describe('HostSettingsModal', () => {
  let controller: MockHostSessionController;
  let mockTownController: TownController;

  beforeEach(() => {
    mockTownController = mock<TownController>();
    controller = new MockHostSessionController(mockTownController);
  });

  const renderModal = (isOpen = true, onClose?: () => void) =>
    render(
      <ChakraProvider>
        <TownControllerContext.Provider value={mockTownController}>
          <HostSettingsModal controller={controller} isOpen={isOpen} onClose={onClose} />
        </TownControllerContext.Provider>
      </ChakraProvider>,
    );

  it('Renders editable inputs and HOST badge when user is host', () => {
    controller.mockIsHost = true;
    renderModal(true);

    expect(screen.getByText('⚙️ Lobby Match Settings')).toBeInTheDocument();
    expect(screen.getByText('HOST (EDITABLE)')).toBeInTheDocument();
    expect(screen.getByText('Save Settings')).toBeInTheDocument();
    expect(screen.getByText('Reset Defaults')).toBeInTheDocument();
  });

  it('Renders disabled inputs and READ-ONLY badge when user is not host', () => {
    controller.mockIsHost = false;
    renderModal(true);

    expect(screen.getByText('READ-ONLY')).toBeInTheDocument();
    expect(screen.queryByText('Save Settings')).not.toBeInTheDocument();
    expect(screen.getByText(/Only the host can modify match settings/i)).toBeInTheDocument();
  });

  it('Saves modified settings and invokes controller.updateSettings', async () => {
    controller.mockIsHost = true;
    renderModal(true);

    const taskInput = screen.getByLabelText(/Tasks Per Crewmate/i);
    fireEvent.change(taskInput, { target: { value: '6' } });

    const saveButton = screen.getByText('Save Settings');
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(controller.updateSettingsSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          tasksPerCrewmate: 6,
        }),
      );
    });
  });

  it('Sends impostorCount null when selecting Auto after custom count', async () => {
    controller.mockIsHost = true;
    controller.mockSettings = {
      ...defaultImpostorSettings,
      impostorCount: 2,
    };
    renderModal(true);

    const impostorSelect = screen.getByLabelText(/Impostors Count/i);
    fireEvent.change(impostorSelect, { target: { value: 'auto' } });

    const saveButton = screen.getByText('Save Settings');
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(controller.updateSettingsSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          impostorCount: null,
        }),
      );
    });
  });

  it('Resets settings to defaults when Reset Defaults is clicked', () => {
    controller.mockIsHost = true;
    controller.mockSettings = {
      ...defaultImpostorSettings,
      tasksPerCrewmate: 8,
    };
    renderModal(true);

    const taskInput = screen.getByLabelText(/Tasks Per Crewmate/i) as HTMLInputElement;
    expect(taskInput.value).toBe('8');

    const resetButton = screen.getByText('Reset Defaults');
    fireEvent.click(resetButton);

    expect(taskInput.value).toBe('4');
  });

  it('Opens automatically when controller emits openSettings', () => {
    render(
      <ChakraProvider>
        <TownControllerContext.Provider value={mockTownController}>
          <HostSettingsModal controller={controller} />
        </TownControllerContext.Provider>
      </ChakraProvider>,
    );

    expect(screen.queryByText('⚙️ Lobby Match Settings')).not.toBeInTheDocument();

    act(() => {
      controller.emit('openSettings');
    });

    expect(screen.getByText('⚙️ Lobby Match Settings')).toBeInTheDocument();
  });

  it('Pauses town controller while open and unpauses when closed', () => {
    const { unmount } = renderModal(true);
    expect(mockTownController.pause).toHaveBeenCalled();

    unmount();
    expect(mockTownController.unPause).toHaveBeenCalled();
  });
});
