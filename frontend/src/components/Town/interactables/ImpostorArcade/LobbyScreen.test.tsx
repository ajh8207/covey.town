// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { ChakraProvider } from '@chakra-ui/react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { CREW_COLOURS, crewColour } from '../../../../classes/impostor/crew/CrewLook';
import { crewProfiles } from '../../../../classes/impostor/crew/CrewProfile';
import { lobbyUi } from '../../../../classes/impostor/hud/LobbyUi';
import ImpostorSessionController, {
  defaultImpostorSettings,
} from '../../../../classes/interactable/ImpostorSessionController';
import TownController from '../../../../classes/TownController';
import TownControllerContext from '../../../../contexts/TownControllerContext';
import LobbyScreen, { PROFILE_SEND_DELAY_MS } from './LobbyScreen';

const OUR_ID = 'our-id';

/** Just the parts of the session controller that the lobby screen reads. */
class FakeSession extends EventEmitter {
  public players = [
    { id: OUR_ID, userName: 'user-ours' },
    { id: 'p2', userName: 'user-two' },
  ];

  public status = 'WAITING_FOR_PLAYERS';

  public host: { id: string } | undefined = { id: OUR_ID };

  public isHost = true;

  public isPlayer = true;

  public canStart = false;

  public isLobbyFull = false;

  public minPlayers = 4;

  public maxPlayers = 10;

  public settings = { ...defaultImpostorSettings };

  public startGame = jest.fn(() => Promise.resolve());

  public joinGame = jest.fn(() => Promise.resolve());

  public leaveGame = jest.fn(() => Promise.resolve());

  public instanceID = 'game-1';

  public profiles: Record<string, { displayName?: string; colour?: number }> = {};

  public setProfile = jest.fn<Promise<void>, [unknown]>(() => Promise.resolve());

  public change(changes: Partial<FakeSession>) {
    Object.assign(this, changes);
    this.emit('gameUpdated');
  }
}

describe('LobbyScreen', () => {
  let session: FakeSession;
  let town: { ourPlayer: { id: string; userName: string }; inShipScene: boolean };
  let exitShipScene: jest.Mock;

  beforeEach(() => {
    session = new FakeSession();
    exitShipScene = jest.fn(() => {
      town.inShipScene = false;
    });
    town = { ourPlayer: { id: OUR_ID, userName: 'user-ours' }, inShipScene: true };
    const townController = Object.assign(town, { exitShipScene }) as unknown as TownController;
    render(
      <ChakraProvider>
        <TownControllerContext.Provider value={townController}>
          <LobbyScreen controller={session as unknown as ImpostorSessionController} />
        </TownControllerContext.Provider>
      </ChakraProvider>,
    );
  });

  afterEach(() => {
    act(() => {
      lobbyUi.close();
      crewProfiles.clear();
    });
  });

  const open = () => act(() => lobbyUi.open());

  it('is closed until it is opened', () => {
    expect(screen.queryByTestId('lobby-screen')).not.toBeInTheDocument();
    open();
    expect(screen.getByTestId('lobby-screen')).toBeInTheDocument();
  });

  it('shows the crew, who is host, who you are, and the open seats', () => {
    open();
    expect(screen.getByTestId('lobby-count')).toHaveTextContent('2 / 10 CREW ABOARD');
    expect(screen.getByTestId(`lobby-seat-${OUR_ID}`)).toHaveTextContent('user-ours');
    expect(screen.getByTestId(`lobby-seat-${OUR_ID}`)).toHaveTextContent('HOST');
    expect(screen.getByTestId(`lobby-seat-${OUR_ID}`)).toHaveTextContent('YOU');
    expect(screen.getByTestId('lobby-seat-p2')).not.toHaveTextContent('HOST');
    expect(screen.getAllByText('OPEN SEAT')).toHaveLength(8);
  });

  it('shows a display name as it is typed, and the user name again when it is emptied', () => {
    open();
    const input = screen.getByTestId('lobby-name-input');
    fireEvent.change(input, { target: { value: 'Night Owl' } });
    expect(screen.getByTestId(`lobby-seat-${OUR_ID}`)).toHaveTextContent('Night Owl');
    fireEvent.change(input, { target: { value: '' } });
    expect(screen.getByTestId(`lobby-seat-${OUR_ID}`)).toHaveTextContent('user-ours');
  });

  it('changes this player colour, and only theirs, when a swatch is clicked', () => {
    open();
    const wanted = CREW_COLOURS.findIndex(colour => colour !== crewColour(OUR_ID));
    const other = crewColour('p2');
    fireEvent.click(screen.getByTestId(`lobby-colour-${wanted}`));
    expect(crewColour(OUR_ID)).toBe(CREW_COLOURS[wanted]);
    expect(crewColour('p2')).toBe(other);
    expect(screen.getByTestId(`lobby-colour-${wanted}`)).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps Start disabled, and says how many are missing, until the match can start', () => {
    open();
    const start = screen.getByTestId('lobby-start-btn');
    expect(start).toBeDisabled();
    expect(start).toHaveTextContent('Need 2 more crew');
    expect(screen.getByTestId('lobby-status')).toHaveTextContent('Waiting for 2 more crew');
  });

  it('lets the host start once the match can start', async () => {
    open();
    act(() =>
      session.change({
        canStart: true,
        players: [...session.players, { id: 'p3', userName: 'c' }, { id: 'p4', userName: 'd' }],
      }),
    );
    fireEvent.click(screen.getByTestId('lobby-start-btn'));
    await waitFor(() => expect(session.startGame).toHaveBeenCalledTimes(1));
  });

  it('shows a player who is not the host that they wait for the host', () => {
    act(() => session.change({ isHost: false, host: { id: 'p2' } }));
    open();
    expect(screen.queryByTestId('lobby-start-btn')).not.toBeInTheDocument();
    expect(screen.getByText('WAITING FOR THE HOST')).toBeInTheDocument();
  });

  it('offers a visitor to join', async () => {
    act(() => session.change({ isPlayer: false, isHost: false }));
    open();
    fireEvent.click(screen.getByTestId('lobby-join-btn'));
    await waitFor(() => expect(session.joinGame).toHaveBeenCalledTimes(1));
  });

  it('leaves the lobby, closes it and goes back to town at once', async () => {
    open();
    fireEvent.click(screen.getByTestId('lobby-leave-btn'));
    await waitFor(() => expect(exitShipScene).toHaveBeenCalledTimes(1));
    expect(session.leaveGame).toHaveBeenCalledTimes(1);
    expect(lobbyUi.isOpen).toBe(false);
  });

  it('stays in the lobby, and says why, when the server refuses the leave', async () => {
    session.leaveGame.mockImplementationOnce(() => Promise.reject(new Error('no')));
    open();
    fireEvent.click(screen.getByTestId('lobby-leave-btn'));
    await waitFor(() => expect(screen.getByText('Could not leave the lobby')).toBeInTheDocument());
    expect(exitShipScene).not.toHaveBeenCalled();
    expect(lobbyUi.isOpen).toBe(true);
  });

  it('does not leave the ship twice when the ship already sent the player to town', async () => {
    session.leaveGame.mockImplementationOnce(() => {
      town.inShipScene = false;
      return Promise.resolve();
    });
    open();
    fireEvent.click(screen.getByTestId('lobby-leave-btn'));
    await waitFor(() => expect(session.leaveGame).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(lobbyUi.isOpen).toBe(false));
    expect(exitShipScene).not.toHaveBeenCalled();
  });

  it('closes by itself when the match starts', () => {
    open();
    act(() => session.change({ status: 'IN_PROGRESS' }));
    expect(lobbyUi.isOpen).toBe(false);
  });

  describe('sharing the name and colour', () => {
    const nameInput = () => screen.getByTestId('lobby-name-input');
    const wait = () =>
      act(() => {
        jest.advanceTimersByTime(PROFILE_SEND_DELAY_MS);
      });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('sends them to the server once, after they stop changing', () => {
      open();
      jest.useFakeTimers();
      fireEvent.change(nameInput(), { target: { value: 'Night Owl ' } });
      fireEvent.click(screen.getByTestId('lobby-colour-3'));
      expect(session.setProfile).not.toHaveBeenCalled();
      wait();
      expect(session.setProfile).toHaveBeenCalledTimes(1);
      expect(session.setProfile).toHaveBeenCalledWith({ displayName: 'Night Owl', colour: 3 });
    });

    it('does not send again once the server shows the same choices', () => {
      open();
      jest.useFakeTimers();
      fireEvent.click(screen.getByTestId('lobby-colour-3'));
      wait();
      act(() => session.change({ profiles: { [OUR_ID]: { colour: 3 } } }));
      wait();
      expect(session.setProfile).toHaveBeenCalledTimes(1);
    });

    it('sends nothing for a visitor who has not joined', () => {
      act(() => session.change({ isPlayer: false, isHost: false }));
      open();
      jest.useFakeTimers();
      fireEvent.click(screen.getByTestId('lobby-colour-3'));
      wait();
      expect(session.setProfile).not.toHaveBeenCalled();
    });

    it('takes the choice back when the server refuses it', async () => {
      session.setProfile.mockRejectedValueOnce('That name is already taken');
      open();
      jest.useFakeTimers();
      fireEvent.change(nameInput(), { target: { value: 'Taken' } });
      expect(screen.getByTestId(`lobby-seat-${OUR_ID}`)).toHaveTextContent('Taken');
      wait();
      jest.useRealTimers();
      await waitFor(() =>
        expect(screen.getByTestId(`lobby-seat-${OUR_ID}`)).toHaveTextContent('user-ours'),
      );
    });

    it('shows the name and colour the server reports for another player', () => {
      open();
      act(() => {
        crewProfiles.applyShared({ p2: { displayName: 'Second Mate', colour: 5 } });
      });
      expect(screen.getByTestId('lobby-seat-p2')).toHaveTextContent('Second Mate');
      expect(crewColour('p2')).toBe(CREW_COLOURS[5]);
    });
  });
});

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
describe('LobbyScreen wardrobe', () => {
  let session: FakeSession;

  beforeEach(() => {
    crewProfiles.clear();
    session = new FakeSession();
    const town = { ourPlayer: { id: OUR_ID, userName: 'user-ours' }, inShipScene: true };
    render(
      <ChakraProvider>
        <TownControllerContext.Provider value={town as unknown as TownController}>
          <LobbyScreen controller={session as unknown as ImpostorSessionController} />
        </TownControllerContext.Provider>
      </ChakraProvider>,
    );
    act(() => lobbyUi.open());
  });

  afterEach(() => {
    act(() => lobbyUi.close());
    crewProfiles.clear();
  });

  it('sends the picked cosmetics to the server with the rest of the profile', async () => {
    fireEvent.click(screen.getByTestId('lobby-wardrobe'));
    fireEvent.click(await screen.findByTestId('wardrobe-item-hat-witch'));
    fireEvent.click(screen.getByTestId('wardrobe-tab-pet'));
    fireEvent.click(screen.getByTestId('wardrobe-item-pet-bat'));
    await waitFor(
      () =>
        expect(session.setProfile).toHaveBeenLastCalledWith({
          hat: 'witch',
          pet: 'bat',
        }),
      { timeout: PROFILE_SEND_DELAY_MS + 2000 },
    );
    // the CI runner renders the wardrobe more slowly than the default 5 s allows (Gurdeep's review)
  }, 10000);

  it('takes a cosmetic off again with None', async () => {
    fireEvent.click(screen.getByTestId('lobby-wardrobe'));
    fireEvent.click(await screen.findByTestId('wardrobe-item-hat-crown'));
    expect(crewProfiles.profileOf(OUR_ID).hat).toBe('crown');
    fireEvent.click(screen.getByTestId('wardrobe-item-hat-none'));
    expect(crewProfiles.profileOf(OUR_ID).hat).toBeUndefined();
  });
});
