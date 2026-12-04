// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// How the plate behind a player's name looks in meetings, as plain CSS values. Pure data, so the
// meeting list and the wardrobe preview draw exactly the same plate.
import type { CSSProperties } from 'react';

/** The look of every plate. The default, no plate, is a name with nothing behind it. */
export const nameplateStyles: Readonly<Record<string, CSSProperties>> = {
  bone: {
    background: 'linear-gradient(#f4efe3, #d9d0bb)',
    color: '#2b2540',
    border: '2px solid #1b1730',
  },
  neon: {
    background: '#10121f',
    color: '#8cf5ff',
    border: '2px solid #38d6ff',
    boxShadow: '0 0 12px #38d6ff, inset 0 0 8px rgba(56, 214, 255, 0.4)',
    textShadow: '0 0 8px #38d6ff',
  },
  slime: {
    background: 'linear-gradient(#7dff4a, #3fb81d)',
    color: '#143a07',
    border: '2px solid #1f6b0e',
  },
  blood: {
    background: 'linear-gradient(#8b1010, #4d0707)',
    color: '#ffd9d9',
    border: '2px solid #2b0000',
  },
  gold: {
    background: 'linear-gradient(#ffe27a, #d6a100)',
    color: '#3b2a00',
    border: '2px solid #7a5a00',
    boxShadow: '0 0 10px rgba(255, 210, 63, 0.6)',
  },
  frost: {
    background: 'linear-gradient(#e8f6ff, #a9d6f5)',
    color: '#16405e',
    border: '2px solid #7fb6dc',
  },
};

/** What every plate shares: its shape and room around the name. */
const plateShape: CSSProperties = {
  display: 'inline-block',
  padding: '1px 12px',
  borderRadius: '999px',
  fontWeight: 700,
  // a long name is shortened inside the plate, so the plate keeps its round ends
  maxWidth: '100%',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  verticalAlign: 'top',
  boxSizing: 'border-box',
};

/**
 * @param id a name plate id, or undefined for none
 * @returns the CSS to draw behind and around the name; empty for no plate
 */
export function nameplateStyle(id: string | undefined): CSSProperties {
  const look = id === undefined ? undefined : nameplateStyles[id];
  return look ? { ...plateShape, ...look } : {};
}
