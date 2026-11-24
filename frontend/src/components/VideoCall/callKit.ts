/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 *
 * The art kit, applied to the login screen and the in-town call bar, so they look like the rest
 * of the game (the ship's lobby, meetings and game over use the same kit).
 */
import type { ChakraProps, InputProps } from '@chakra-ui/react';
import { KIT_BODY_FONT, KIT_DISPLAY_FONT } from '../../classes/impostor/hud/KitStyle';
import { kitColours, KIT_EXTRUDE } from '../Town/interactables/ImpostorArcade/GraveyardKit';

/** A block of the login form: dark glass with a faint cream edge */
export const loginSection: ChakraProps = {
  bg: 'rgba(12, 10, 26, 0.42)',
  borderWidth: '1px',
  borderColor: 'rgba(244, 230, 200, 0.16)',
  borderRadius: 'lg',
  p: 4,
};

/** A heading inside the login form */
export const loginHeading: ChakraProps = {
  fontFamily: KIT_DISPLAY_FONT,
  fontWeight: 'normal',
  fontSize: '18px',
  color: kitColours.amber,
  mb: 3,
};

/** The big welcome line, with the kit's extruded edge so it reads over the painting */
export const loginTitle: ChakraProps = {
  fontFamily: KIT_DISPLAY_FONT,
  fontWeight: 'normal',
  fontSize: { base: '26px', md: '34px' },
  color: kitColours.cream,
  textShadow: KIT_EXTRUDE,
  textAlign: 'center',
};

/** A form label */
export const loginLabel: ChakraProps = {
  fontFamily: KIT_BODY_FONT,
  fontWeight: 700,
  fontSize: 'sm',
  color: kitColours.cream,
};

/** A text box on dark glass */
export const loginField: InputProps = {
  bg: 'rgba(12, 10, 26, 0.55)',
  color: kitColours.cream,
  borderColor: 'rgba(244, 230, 200, 0.3)',
  fontFamily: KIT_BODY_FONT,
  focusBorderColor: kitColours.amber,
  _hover: { borderColor: kitColours.seafoam },
  _placeholder: { color: kitColours.muted },
};

/** Body text on the dark panel */
export const loginText: ChakraProps = {
  fontFamily: KIT_BODY_FONT,
  color: kitColours.cream,
};

/** The in-town bar that holds the call buttons */
export const callBar: ChakraProps = {
  bg: 'rgba(27, 23, 48, 0.9)',
  borderWidth: '2px',
  borderColor: 'rgba(244, 230, 200, 0.22)',
  borderRadius: 'full',
  boxShadow: '0 6px 18px rgba(0, 0, 0, 0.45)',
  // the same rim on every side keeps the pills' curves parallel to the bar's
  p: 2,
};

/** Space between the call buttons: wider than the rim, so each pill reads as its own button */
export const CALL_BUTTON_GAP = 3;

/** Height of the buttons in the in-town bar, in pixels */
export const CALL_BUTTON_HEIGHT = 36;
