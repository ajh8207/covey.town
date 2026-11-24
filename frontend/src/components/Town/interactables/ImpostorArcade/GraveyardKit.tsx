// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { Button, ButtonProps, ChakraProps, HStack, keyframes } from '@chakra-ui/react';
import React, { useEffect, useState } from 'react';
import { crewColour } from '../../../../classes/impostor/crew/CrewLook';
import {
  KIT_BODY_FONT,
  KIT_DIGIT_FONT,
  KIT_DISPLAY_FONT,
} from '../../../../classes/impostor/hud/KitStyle';

/** Where the art kit lives under public/. */
const KIT_PATH = '/assets/ui/kit';

/** The art kit's colours (Job B). */
export const kitColours = {
  ink: '#2A1E35',
  cream: '#F4E6C8',
  amber: '#F5A54A',
  coral: '#E8574A',
  seafoam: '#7FC8B8',
  night: '#1B1730',
  glass: '#2E6A6E',
  muted: '#A79BB5',
  disabledText: '#5A4E66',
};

/** The full-screen paintings (Job O). */
export const kitScreens = {
  title: `${KIT_PATH}/screens/27_screen_title_16x9.webp`,
  revealCrew: `${KIT_PATH}/screens/28_screen_reveal_crew.webp`,
  revealImpostor: `${KIT_PATH}/screens/29_screen_reveal_impostor.webp`,
  emergencyRays: `${KIT_PATH}/screens/30_rays.svg`,
  emergencyArt: `${KIT_PATH}/screens/30_screen_splash_emergency_fg.webp`,
  bodyRays: `${KIT_PATH}/screens/31_rays.svg`,
  bodyArt: `${KIT_PATH}/screens/31_screen_splash_body_fg.webp`,
  eject: `${KIT_PATH}/screens/32_screen_eject.webp`,
  winCrew: `${KIT_PATH}/screens/33_screen_win_crew.webp`,
  winImpostor: `${KIT_PATH}/screens/34_screen_win_impostor.webp`,
};

/**
 * The name of a pose cut-out (Job O).
 *
 * @param name the pose, for example 'win_wave'
 * @returns its address
 */
export function kitPose(name: string): string {
  return `${KIT_PATH}/poses/${name}.webp`;
}

/**
 * A piece of kit art by file name.
 *
 * @param name the file name, for example 'logo.webp'
 * @returns its address
 */
export function kitArt(name: string): string {
  return `${KIT_PATH}/${name}`;
}

/** Display type with the kit's chunky extruded edge, so it reads over any painting. */
export const KIT_EXTRUDE = `0 3px 0 ${kitColours.ink}, 0 6px 0 rgba(42, 30, 53, 0.55)`;

/** Props for the dim layer behind a framed window. */
export const kitOverlay = { bg: 'rgba(16, 19, 38, 0.84)' };

/** Props for a window's title. */
export const kitTitle: ChakraProps = {
  fontFamily: KIT_DISPLAY_FONT,
  fontWeight: 'normal',
  fontSize: '22px',
  color: kitColours.amber,
};

/** Props for a form label. */
export const kitLabel: ChakraProps = {
  fontFamily: KIT_BODY_FONT,
  fontWeight: 700,
  fontSize: 'sm',
  color: kitColours.cream,
  mb: 1,
};

/** Props for a number box or drop-down: terminal digits on dark glass. */
export const kitField = {
  bg: 'rgba(12, 10, 26, 0.55)',
  color: kitColours.cream,
  fontFamily: KIT_DIGIT_FONT,
  fontSize: '23px',
  h: '38px',
  focusBorderColor: kitColours.amber,
  _hover: { borderColor: kitColours.seafoam },
  _disabled: { opacity: 0.8, cursor: 'not-allowed' },
  // The drop-down's list is drawn by the browser on white, so its text must stay dark.
  sx: { '> option': { color: kitColours.ink, fontFamily: KIT_BODY_FONT, fontSize: '15px' } },
};

const panelShapes = {
  lg: { width: '40px 40px 56px 40px', slice: '80 80 112 80' },
  sm: { width: '28px 28px 36px 28px', slice: '56 56 72 56' },
};

/**
 * Props that turn a box into a CRT panel. The art stretches by nine-slice, so it fits any content.
 *
 * @param size which panel art to use
 * @returns the props
 */
export function kitPanelProps(size: 'lg' | 'sm' = 'lg'): ChakraProps {
  const shape = panelShapes[size];
  return {
    bg: 'transparent',
    boxShadow: 'none',
    color: kitColours.cream,
    fontFamily: KIT_BODY_FONT,
    sx: {
      borderStyle: 'solid',
      borderWidth: shape.width,
      borderImage: `url(${kitArt(`panel_crt_${size}.png`)}) ${shape.slice} fill / ${shape.width}`,
    },
  };
}

/**
 * Props that make a modal's content fill the screen with a painting.
 *
 * @param painting the address of the painting
 * @returns the props
 */
export function kitScreenProps(painting: string): ChakraProps {
  return {
    m: 0,
    minH: '100vh',
    maxW: '100vw',
    borderRadius: 0,
    overflow: 'hidden',
    boxShadow: 'none',
    color: kitColours.cream,
    fontFamily: KIT_BODY_FONT,
    textAlign: 'center',
    bgColor: kitColours.night,
    bgImage: `url(${painting})`,
    bgSize: 'cover',
    bgPosition: 'center bottom',
    bgRepeat: 'no-repeat',
  };
}

/**
 * How far above the screen's bottom edge a painting's stage is. A painting set to cover the
 * screen from the bottom is drawn as tall as the larger of the screen's height and its own
 * proportional height, so this holds at any window shape.
 *
 * @param stageY where the stage is in the painting, from 0 (top) to 1 (bottom)
 * @param aspect the painting's width divided by its height
 * @returns a CSS length
 */
export function kitStageBottom(stageY: number, aspect: number): string {
  return `calc(${(1 - stageY).toFixed(4)} * max(100vh, ${(100 / aspect).toFixed(3)}vw))`;
}

/**
 * How far from the screen's left edge a point on a centred, covering painting is.
 *
 * @param stageX where the point is in the painting, from 0 (left) to 1 (right)
 * @param aspect the painting's width divided by its height
 * @returns a CSS length
 */
export function kitStageLeft(stageX: number, aspect: number): string {
  const width = `max(100vw, ${(aspect * 100).toFixed(2)}vh)`;
  return `calc(${stageX} * ${width} - (${width} - 100vw) / 2)`;
}

const pillArt = {
  amber: 'btn_pill_idle.png',
  danger: 'btn_pill_danger.png',
};

/**
 * Props that turn a Chakra button into a kit pill. It stays a real button, so loading, disabled
 * and keyboard behaviour are Chakra's own.
 *
 * @param tone amber for the main action, danger for leaving, quiet for a secondary action
 * @param height the height in pixels
 * @returns the props
 */
export function kitButtonProps(
  tone: 'amber' | 'danger' | 'quiet' = 'amber',
  height = 48,
): ButtonProps {
  const shared: ButtonProps = {
    variant: 'unstyled',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    h: `${height}px`,
    minW: 0,
    flexShrink: 0,
    whiteSpace: 'nowrap',
    fontFamily: KIT_DISPLAY_FONT,
    fontWeight: 'normal',
    fontSize: `${Math.round(height * 0.34)}px`,
    lineHeight: 1,
    transition: 'filter 120ms ease, transform 120ms ease',
    _focus: { boxShadow: `0 0 0 3px ${kitColours.seafoam}` },
  };
  if (tone === 'quiet') {
    return {
      ...shared,
      // the whole shorthand, not px: the unstyled variant's padding: 0 is emitted after px and won
      p: `0 ${Math.round(height * 0.6)}px`,
      fontSize: `${Math.round(height * 0.3)}px`,
      color: kitColours.cream,
      borderWidth: '2px',
      borderColor: 'rgba(244, 230, 200, 0.45)',
      borderRadius: 'full',
      _hover: { bg: 'rgba(244, 230, 200, 0.12)', _disabled: { bg: 'transparent' } },
      _active: { transform: 'translateY(1px)' },
      _disabled: { opacity: 0.5, cursor: 'not-allowed' },
    };
  }
  const cap = Math.round(height / 2);
  return {
    ...shared,
    color: tone === 'danger' ? '#FFF4E0' : kitColours.ink,
    sx: {
      borderStyle: 'solid',
      borderWidth: `0 ${cap}px`,
      borderImage: `url(${kitArt(pillArt[tone])}) 0 64 0 64 fill / 0 ${cap}px`,
    },
    _hover: { filter: 'brightness(1.08)', _disabled: { filter: 'none' } },
    _active: {
      borderImageSource: `url(${kitArt('btn_pill_pressed.png')})`,
      transform: 'translateY(2px)',
    },
    _disabled: {
      borderImageSource: `url(${kitArt('btn_pill_disabled.png')})`,
      color: kitColours.disabledText,
      opacity: 1,
      cursor: 'not-allowed',
    },
  };
}

const chipColours = {
  amber: kitColours.amber,
  coral: kitColours.coral,
  seafoam: kitColours.seafoam,
  cream: kitColours.cream,
  muted: kitColours.muted,
};

/**
 * Props that turn a Chakra badge into a small kit label.
 *
 * @param tone the label's colour
 * @returns the props
 */
export function kitChipProps(tone: keyof typeof chipColours): ChakraProps & { variant: string } {
  return {
    variant: 'solid',
    bg: chipColours[tone],
    color: kitColours.ink,
    fontFamily: KIT_DISPLAY_FONT,
    fontWeight: 'normal',
    fontSize: '11px',
    px: 2,
    py: '3px',
    borderRadius: 'md',
  };
}

/**
 * A player's crew colour as CSS.
 *
 * @param playerID the player
 * @returns the colour
 */
export function crewColourCss(playerID: string): string {
  return `#${crewColour(playerID).toString(16).padStart(6, '0')}`;
}

/** Drops in from slightly too large, like a stamp. */
export const kitStampIn = keyframes`
  from { opacity: 0; transform: scale(1.5); }
  to { opacity: 1; transform: scale(1); }
`;

/** Rises into place. */
export const kitRiseIn = keyframes`
  from { opacity: 0; transform: translateY(40px); }
  to { opacity: 1; transform: translateY(0); }
`;

/** Slides the meeting tablet up from below the screen, with a small overshoot. */
export const kitSlideUp = keyframes`
  from { transform: translateY(105%); }
  70% { transform: translateY(-2%); }
  to { transform: translateY(0); }
`;

/** Fades in. */
export const kitFadeIn = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`;

/** Carries an ejected player out of the airlock and across space, spinning. */
export const kitTumble = keyframes`
  from { transform: translate(0, 0) rotate(0deg) scale(0.35); opacity: 0; }
  8% { opacity: 1; }
  to { transform: translate(96vw, -8vh) rotate(900deg) scale(1); }
`;

/**
 * An animation that switches off for people who ask their system for less motion.
 *
 * @param animation a CSS animation value
 * @returns style that plays it
 */
export function kitMotion(animation: string): Record<string, unknown> {
  return {
    animation,
    '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
  };
}

/**
 * The scale that fits a fixed-size layout inside the window, kept up to date on resize.
 *
 * @param width the layout's width in pixels
 * @param height the layout's height in pixels
 * @returns the scale to apply
 */
export function useFitScale(width: number, height: number): number {
  const [scale, setScale] = useState<number>(1);
  useEffect(() => {
    const measure = () =>
      setScale(Math.min(window.innerWidth / width, window.innerHeight / height));
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [width, height]);
  return scale;
}

export interface KitStepperProps {
  /** What the buttons change, in a word or two, for screen readers. */
  label: string;
  /** Whether the buttons are switched off. */
  isDisabled?: boolean;
  /** Called with -1 for the minus button and 1 for the plus button. */
  onStep: (direction: 1 | -1) => void;
  /** The number box the buttons sit around. */
  children: React.ReactNode;
}

/**
 * KitStepper puts a round minus and plus button around a number box, so a setting can be changed
 * with a click. The box stays a normal input, so typing a number still works.
 */
export function KitStepper({ label, isDisabled, onStep, children }: KitStepperProps): JSX.Element {
  const button = (direction: 1 | -1) => (
    <Button
      variant='unstyled'
      flex='none'
      minW={0}
      w='38px'
      h='38px'
      borderRadius='full'
      bg={kitColours.amber}
      color={kitColours.ink}
      fontFamily={KIT_DISPLAY_FONT}
      fontWeight='normal'
      fontSize='22px'
      lineHeight={1}
      boxShadow={`0 3px 0 ${kitColours.ink}`}
      transition='filter 120ms ease, transform 120ms ease'
      _hover={{ filter: 'brightness(1.1)', _disabled: { filter: 'none' } }}
      _active={{ transform: 'translateY(2px)', boxShadow: 'none' }}
      _disabled={{ bg: kitColours.muted, opacity: 0.45, cursor: 'not-allowed' }}
      isDisabled={isDisabled}
      aria-label={`${direction > 0 ? 'Increase' : 'Decrease'} ${label}`}
      onClick={() => onStep(direction)}>
      {direction > 0 ? '+' : '-'}
    </Button>
  );
  return (
    <HStack
      spacing={2}
      sx={{
        'input': { textAlign: 'center', MozAppearance: 'textfield' },
        'input::-webkit-outer-spin-button, input::-webkit-inner-spin-button': {
          WebkitAppearance: 'none',
          margin: 0,
        },
      }}>
      {button(-1)}
      {children}
      {button(1)}
    </HStack>
  );
}
