<!-- AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. -->
# Graveyard Shift arcade cabinet art

`graveyard-shift-cabinet.png` is the cabinet drawn on the town map at the two arcade objects.

- Original pixel art made for this project by an AI agent (Claude Code), prompted by Kush, drawn
  from code. No third-party assets.
- 4 idle frames in one strip, each frame 64 x 104 pixels (strip is 256 x 104).
- Origin is pixel (32, 72) of a frame: that pixel sits on the centre of the arcade object. The
  soft floor glow is in the bottom rows (90 to 103).
- The idle loop plays at about 6 frames per second (160 ms per frame).
- The values are kept in `ArcadeCabinetLook.ts` next to `ImpostorArcade.ts`.
