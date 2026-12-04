// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { Box, Image, keyframes } from '@chakra-ui/react';
import React, { useEffect, useState } from 'react';
import {
  CosmeticLook,
  visorColour,
} from '../../../../classes/impostor/cosmetics/CosmeticsCatalogue';
import { PET_GROUND_Y, PET_SIZE } from '../../../../classes/impostor/cosmetics/CosmeticArt';
import {
  HatLayerUrls,
  hatLayerUrls,
  itemImageUrl,
  portraitVisorMaskUrl,
  skinImageUrl,
} from '../../../../classes/impostor/cosmetics/CosmeticImages';
import {
  portraitHeads,
  PortraitPose,
  antennaCut,
  hatCss,
  hatOverhang,
} from '../../../../classes/impostor/cosmetics/PortraitFit';
import { kitArt, kitPose } from './GraveyardKit';
import { petWalkOf } from '../../../../classes/impostor/cosmetics/CosmeticManifest';
import { gaitOf, loopFps } from '../../../../classes/impostor/cosmetics/PetMotion';

/** The art kit poses a crewmate can be drawn in, each with the mask of its suit. */
export type CrewPose = PortraitPose;

/** Each pose's painting, the mask of its suit (the part that takes the colour), and its shape. */
const crewPoses: Readonly<Record<CrewPose, { art: string; suit: string; aspect: string }>> = {
  handsOnHips: {
    art: kitPose('reveal_hands_on_hips'),
    suit: kitArt('poses/reveal_hands_on_hips_suit.png'),
    aspect: '452 / 720',
  },
  tumble: {
    art: kitPose('eject_tumble'),
    suit: kitArt('poses/eject_tumble_suit.png'),
    aspect: '720 / 701',
  },
  shrug: {
    art: kitPose('meeting_shrug'),
    suit: kitArt('poses/meeting_shrug_suit.png'),
    aspect: '653 / 720',
  },
};

/** How wide a suit pattern is drawn, in pixels: as wide as a crewmate frame in the ship. */
const SKIN_WIDTH_PX = 202;

/**
 * The steps of a pet's walk loop strip, played by sliding the strip one frame at a time.
 *
 * @param frames how many frames the strip has
 * @returns the CSS keyframes
 */
function petWalkLoop(frames: number) {
  return keyframes`
    from { background-position: 0 0; }
    to { background-position: -${frames * 100}% 0; }
  `;
}

/** How tall a pet's picture is beside a portrait, as a share of the portrait's height. */
const PET_SHARE = 0.5;

export interface CrewPortraitProps {
  /** The suit colour, as CSS. */
  colour: string;
  /** How tall to draw the crewmate, as a CSS length. */
  height: string;
  /** True for an empty seat: only the outline of a crewmate is drawn. */
  isEmpty?: boolean;
  /** The pose; hands on hips if left out. */
  pose?: CrewPose;
  /** The hat, visor, suit pattern and pet the crewmate wears. */
  look?: CosmeticLook;
  /** Whether to draw the pet beside the crewmate. */
  showPet?: boolean;
  /** Whether the pet plays its walk loop (the wardrobe's preview) */
  animatePet?: boolean;
  /** Whether to leave room above for the hat, so it covers nothing over the portrait. */
  headroom?: boolean;
}

/**
 * The white mask of a painting's visor, once it has been made.
 *
 * @param pose which painting
 * @param art the painting's address
 * @param wanted whether a mask is needed
 * @returns the mask's address, or undefined while there is none
 */
function useVisorMask(pose: CrewPose, art: string, wanted: boolean): string | undefined {
  const [made, setMade] = useState<{ pose: CrewPose; url: string }>();
  useEffect(() => {
    let live = true;
    if (wanted) {
      portraitVisorMaskUrl(pose, art).then(url => {
        if (live && url) {
          setMade({ pose, url });
        }
      });
    }
    return () => {
      live = false;
    };
  }, [pose, art, wanted]);
  return wanted && made?.pose === pose ? made.url : undefined;
}

/**
 * A hat's pictures for a portrait: split into the part behind the head and the part in front
 * once they are made, the whole hat in front until then.
 *
 * @param id the hat, or undefined for none
 * @returns the pictures, or undefined for no hat
 */
function useHatLayers(id: string | undefined): HatLayerUrls | undefined {
  const [made, setMade] = useState<{ id: string; layers: HatLayerUrls }>();
  useEffect(() => {
    let live = true;
    if (id) {
      hatLayerUrls(id).then(layers => {
        if (live && layers) {
          setMade({ id, layers });
        }
      });
    }
    return () => {
      live = false;
    };
  }, [id]);
  if (!id) {
    return undefined;
  }
  if (made?.id === id) {
    return made.layers;
  }
  const whole = itemImageUrl('hat', id);
  return whole ? { front: whole } : undefined;
}

/** A mask picture stretched over the whole portrait, in both spellings browsers know. */
function maskedBy(url: string) {
  return {
    maskImage: `url(${url})`,
    maskSize: '100% 100%',
    WebkitMaskImage: `url(${url})`,
    WebkitMaskSize: '100% 100%',
  };
}

/**
 * CrewPortrait draws one crewmate from the art kit in any suit colour, wearing their cosmetics.
 * The colour (and the suit pattern) is laid over the suit only, multiplied in, so the ink lines,
 * the helmet and the badge keep their own colours; the visor colour covers only the glass; a hat
 * is placed on the helmet of that pose and is never stretched. The lobby line-up, the wardrobe,
 * the role reveal, the meeting tablet and the eject all use it.
 */
export default function CrewPortrait({
  colour,
  height,
  isEmpty,
  pose = 'handsOnHips',
  look,
  showPet,
  headroom,
  animatePet,
}: CrewPortraitProps): JSX.Element {
  const { art, suit, aspect } = crewPoses[pose];
  const worn = isEmpty ? undefined : look;
  const visor = visorColour(worn?.visor);
  const visorMask = useVisorMask(pose, art, visor !== undefined);
  const pattern = worn?.skin
    ? skinImageUrl(worn.skin, SKIN_WIDTH_PX, Math.round(SKIN_WIDTH_PX / portraitHeads[pose].aspect))
    : undefined;
  const hatLayers = useHatLayers(worn?.hat);
  const hat = worn?.hat ? hatCss(pose, worn.hat) : undefined;
  const hatImage = (src: string, testID: string) =>
    hat && (
      <Image
        src={src}
        alt=''
        draggable={false}
        position='absolute'
        left={`${hat.leftPercent}%`}
        top={`${hat.topPercent}%`}
        w={`${hat.widthPercent}%`}
        maxW='none'
        h='auto'
        pointerEvents='none'
        transform={`translate(-50%, ${hat.shiftYPercent}%) rotate(${hat.rotateDeg}deg)`}
        transformOrigin={`50% ${-hat.shiftYPercent}%`}
        data-testid={testID}
      />
    );
  const walk = animatePet && worn?.pet ? petWalkOf(worn.pet) : undefined;
  const petPicture = showPet && worn?.pet ? itemImageUrl('pet', worn.pet) : undefined;
  const portrait = (
    <Box
      position='relative'
      flex='none'
      h={height}
      sx={{ aspectRatio: aspect, isolation: 'isolate' }}>
      {/* the part of a wrapping hat behind the head, under the painting */}
      {hat && hatLayers?.back && hatImage(hatLayers.back, 'portrait-hat-back')}
      <Image
        src={art}
        alt=''
        // positioned, so a hat's back layer listed before it is drawn under it
        position='relative'
        // a hat worn over the whole helmet hides the antenna
        clipPath={
          antennaCut(pose, worn?.hat) > 0
            ? `inset(${(antennaCut(pose, worn?.hat) * 100).toFixed(2)}% 0 0 0)`
            : undefined
        }
        w='100%'
        h='100%'
        draggable={false}
        opacity={isEmpty ? 0.22 : 1}
        filter={isEmpty ? 'brightness(0)' : undefined}
      />
      {!isEmpty && (
        <Box
          position='absolute'
          inset={0}
          bgColor={colour}
          transition='background-color 220ms ease'
          sx={{
            mixBlendMode: 'multiply',
            ...(pattern
              ? {
                  backgroundImage: `url(${pattern})`,
                  backgroundSize: '100% 100%',
                  backgroundBlendMode: 'multiply',
                }
              : {}),
            ...maskedBy(suit),
          }}
        />
      )}
      {visor !== undefined && visorMask && (
        <Box
          position='absolute'
          inset={0}
          bgColor={`#${visor.toString(16).padStart(6, '0')}`}
          sx={maskedBy(visorMask)}
          data-testid='portrait-visor'
        />
      )}
      {hat && hatLayers && hatImage(hatLayers.front, 'portrait-hat')}
      {petPicture && walk && (
        <Box
          position='absolute'
          h={`${PET_SHARE * 100}%`}
          sx={{
            aspectRatio: '1 / 1',
            backgroundImage: `url(${walk.url})`,
            backgroundSize: `${walk.frames * 100}% 100%`,
            animation: `${petWalkLoop(walk.frames)} ${
              walk.frames / loopFps(gaitOf(worn?.pet ?? ''))
            }s steps(${walk.frames}) infinite`,
          }}
          left='-42%'
          bottom={`${-(1 - PET_GROUND_Y / PET_SIZE) * PET_SHARE * 100}%`}
          pointerEvents='none'
          data-testid='portrait-pet'
        />
      )}
      {petPicture && !walk && (
        <Image
          src={petPicture}
          alt=''
          draggable={false}
          position='absolute'
          h={`${PET_SHARE * 100}%`}
          w='auto'
          maxW='none'
          left='-42%'
          bottom={`${-(1 - PET_GROUND_Y / PET_SIZE) * PET_SHARE * 100}%`}
          pointerEvents='none'
          data-testid='portrait-pet'
        />
      )}
    </Box>
  );
  if (!headroom) {
    return portrait;
  }
  // padding on a wrapper, not a margin: a stack around the portrait would override a margin
  return (
    <Box flex='none' pt={`calc(${height} * ${hatOverhang(pose, worn?.hat)})`}>
      {portrait}
    </Box>
  );
}
