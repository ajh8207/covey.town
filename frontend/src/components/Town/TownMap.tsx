import React from 'react';
import Phaser from 'phaser';
import { useEffect, useState } from 'react';
import useTownController from '../../hooks/useTownController';
import SocialSidebar from '../SocialSidebar/SocialSidebar';
import NewConversationModal from './interactables/NewCoversationModal';
import ImpostorShipScene from './ImpostorShipScene';
import TownGameScene from './TownGameScene';
import GameAreaWrapper from './interactables/GamesArea';
import ImpostorModals from './interactables/ImpostorArcade/ImpostorModals';
import useChatContext from '../VideoCall/VideoFrontend/hooks/useChatContext/useChatContext';
import ChatWindow from '../VideoCall/VideoFrontend/components/ChatWindow/ChatWindow';
import clsx from 'clsx';
import { createStyles, makeStyles, Theme } from '@material-ui/core';
import { isFullscreenKey, syncFullscreenLayout, toggleGameFullscreen } from './gameFullscreen';

const useStyles = makeStyles((theme: Theme) =>
  createStyles({
    chatWindowContainer: {
      'pointerEvents': 'auto',
      'background': '#FFFFFF',
      'zIndex': 1000,
      'display': 'flex',
      'flexDirection': 'column',
      'borderLeft': '1px solid #E4E7E9',
      [theme.breakpoints.down('sm')]: {
        position: 'fixed',
        top: 0,
        left: 0,
        bottom: 0,
        right: 0,
        zIndex: 100,
      },
      'position': 'fixed',
      'bottom': 0,
      'left': 0,
      'top': 0,
      'max-width': '250px',
    },
    hide: {
      display: 'none',
    },
  }),
);

/** How many world pixels tall the view is, whatever the size of the window (the original frame) */
const VIEW_HEIGHT = 600;

export default function TownMap(): JSX.Element {
  const coveyTownController = useTownController();
  const { isChatWindowOpen } = useChatContext();
  const classes = useStyles();
  // AI assistance: written with Claude Code, prompted by Kush. Aboard the ship, the town's player
  // list is hidden and the game takes the whole window (see .in-ship in App.css).
  const [inShip, setInShip] = useState<boolean>(coveyTownController.inShipScene);
  useEffect(() => {
    const boarded = () => setInShip(true);
    const left = () => setInShip(false);
    coveyTownController.addListener('launchImpostorShip', boarded);
    coveyTownController.addListener('exitImpostorShip', left);
    return () => {
      coveyTownController.removeListener('launchImpostorShip', boarded);
      coveyTownController.removeListener('exitImpostorShip', left);
    };
  }, [coveyTownController]);

  useEffect(() => {
    const config = {
      type: Phaser.AUTO,
      backgroundColor: '#000000',
      parent: 'map-container',
      render: { pixelArt: true, powerPreference: 'high-performance' },
      scale: {
        expandParent: false,
        // AI assistance: written with Claude Code, prompted by Kush. The view is always
        // VIEW_HEIGHT world pixels tall and as wide as the window's proportions need (see
        // fitViewToContainer below), so the zoom stays as before, the canvas fills the window and
        // the camera keeps the player centered.
        mode: Phaser.Scale.ScaleModes.FIT,
        autoCenter: Phaser.Scale.Center.CENTER_BOTH,
        autoRound: true,
      },
      width: 800,
      height: VIEW_HEIGHT,
      // AI assistance: written with Claude Code, prompted by Kush. At most 90 frames a second
      // (Kush's choice, Nov 10): a 144 or 165 Hz screen no longer draws every refresh, which
      // saves the GPU on low-power laptops. The ship's physics runs in fixed steps, so walking
      // speed does not change.
      fps: { target: 30, limit: 90 },
      physics: {
        default: 'arcade',
        arcade: {
          gravity: { y: 0 }, // Top down game, so no gravity
        },
      },
    };

    const game = new Phaser.Game(config);

    // Keeps the view VIEW_HEIGHT tall and as wide as the container's proportions need: the canvas
    // then fills the container with no bars, and the extra width shows more of the map sideways.
    const container = document.getElementById('map-container');
    const fitViewToContainer = () => {
      if (!container || container.clientWidth === 0 || container.clientHeight === 0) {
        return;
      }
      // AI assistance: written with Claude Code, prompted by Kush. A scene can ask for a sharper
      // view by storing a 'renderScale' in the game registry (the ship scene does): the view then
      // has that many times more pixels but shows the same part of the world, because the scene
      // zooms its camera by the same factor. Without the key the view is VIEW_HEIGHT pixels tall,
      // as before.
      const renderScale = (game.registry.get('renderScale') as number | undefined) ?? 1;
      const height = Math.round(VIEW_HEIGHT * renderScale);
      const width = Math.round((height * container.clientWidth) / container.clientHeight);
      // Phaser measures its parent only when the window resizes, so measure it here too: the
      // container also changes size on its own (full screen with F hides the side panel).
      const parentChanged = game.scale.getParentBounds();
      if (width !== game.scale.gameSize.width || height !== game.scale.gameSize.height) {
        game.scale.setGameSize(width, height);
      } else if (parentChanged) {
        game.scale.refresh();
      }
    };
    game.events.on('fitView', fitViewToContainer);
    const resizeObserver =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(fitViewToContainer);
    if (container) {
      resizeObserver?.observe(container);
    }
    fitViewToContainer();

    const newGameScene = new TownGameScene(coveyTownController);
    game.scene.add('coveyBoard', newGameScene, true);
    game.scene.add('impostorShip', ImpostorShipScene, false);
    const pauseListener = newGameScene.pause.bind(newGameScene);
    const unPauseListener = () => {
      if (coveyTownController.inShipScene) {
        return;
      }
      newGameScene.resume();
    };
    const preventZoom = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    };
    window.addEventListener('wheel', preventZoom, { passive: false });
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. F shows
    // only the game, full screen; F again (or Esc) brings back the normal layout.
    const fullscreenKey = (e: KeyboardEvent) => {
      if (isFullscreenKey(e)) {
        toggleGameFullscreen(document);
      }
    };
    const fullscreenLayout = () =>
      syncFullscreenLayout(document, document.getElementById('app-container'));
    window.addEventListener('keydown', fullscreenKey);
    document.addEventListener('fullscreenchange', fullscreenLayout);
    coveyTownController.addListener('pause', pauseListener);
    coveyTownController.addListener('unPause', unPauseListener);
    return () => {
      window.removeEventListener('wheel', preventZoom);
      window.removeEventListener('keydown', fullscreenKey);
      document.removeEventListener('fullscreenchange', fullscreenLayout);
      coveyTownController.removeListener('pause', pauseListener);
      coveyTownController.removeListener('unPause', unPauseListener);
      resizeObserver?.disconnect();
      game.events.off('fitView', fitViewToContainer);
      game.destroy(true);
    };
  }, [coveyTownController]);

  return (
    <div id='app-container' className={clsx({ 'in-ship': inShip })}>
      <NewConversationModal />
      <GameAreaWrapper />
      <ImpostorModals />
      <aside className={clsx(classes.chatWindowContainer, { [classes.hide]: !isChatWindowOpen })}>
        <ChatWindow />
      </aside>

      <div id='map-container' />
      <div id='social-container'>
        <SocialSidebar />
      </div>
    </div>
  );
}
