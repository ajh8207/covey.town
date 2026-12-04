// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { CrewProfileStore, sameProfile } from '../crew/CrewProfile';
import {
  drawHat,
  drawPet,
  drawSkin,
  hatFit,
  hatWrap,
  isBehindHead,
  seededRandom,
} from './CosmeticArt';
import { visorAmount } from './CosmeticCanvas';
import { paintedArtUrl, petRigOf, petWalkOf, setManifest } from './CosmeticManifest';
import {
  catalogue,
  COSMETIC_SLOTS,
  HATS,
  NAMEPLATES,
  PETS,
  SKINS,
  VISORS,
  isCosmeticId,
  lookOf,
  sameLook,
  visorColour,
} from './CosmeticsCatalogue';
import { MAX_HAT_TURN, domeTop, hatPlacement, hatRise, measureHead } from './HeadAnchors';
import { nameplateStyles, nameplateStyle } from './Nameplates';
import {
  PET_BEHIND_PX,
  PET_MAX_LEAN,
  PET_SNAP_PX,
  gaitOf,
  petLift,
  petPose,
  footOffset,
  stepPhaseFor,
  walkFrame,
  WALK_FPS,
  STEP_FPS,
  loopFps,
} from './PetMotion';
import { OwnerTrail, PET_START_BESIDE_PX, PetFollower } from './PetTrail';
import { antennaCut, hatCss, hatOverhang, portraitHeads } from './PortraitFit';

/** A pen that accepts every call, so a drawing can run where there is no canvas. */
function anyPen(): CanvasRenderingContext2D {
  const nothing: unknown = new Proxy(function pen() {} as unknown as object, {
    get: () => nothing,
    set: () => true,
    apply: () => nothing,
  });
  return nothing as CanvasRenderingContext2D;
}

const ids = (items: ReadonlyArray<{ id: string }>) => items.map(item => item.id);

describe('The catalogue', () => {
  it('lists the same items as the server (keep the two lists equal)', () => {
    expect(ids(HATS)).toEqual([
      'witch',
      'pumpkin',
      'crown',
      'beanie',
      'catears',
      'halo',
      'chef',
      'cowboy',
      'tophat',
      'headphones',
      'sprout',
      'party',
    ]);
    expect(ids(PETS)).toEqual(['ghostling', 'bat', 'blackcat', 'pumpkinpal', 'skullpup', 'spider']);
    expect(ids(VISORS)).toEqual([
      'cyan',
      'magenta',
      'lime',
      'crimson',
      'ice',
      'shadow',
      'gold',
      'violet',
    ]);
    expect(ids(SKINS)).toEqual([
      'stripes',
      'spots',
      'camo',
      'checker',
      'hazard',
      'gradient',
      'stars',
      'bones',
    ]);
    expect(ids(NAMEPLATES)).toEqual(['bone', 'neon', 'slime', 'blood', 'gold', 'frost']);
  });

  it('gives every item a name of its own inside its slot', () => {
    COSMETIC_SLOTS.forEach(slot => {
      expect(new Set(ids(catalogue[slot])).size).toBe(catalogue[slot].length);
      expect(new Set(catalogue[slot].map(item => item.name)).size).toBe(catalogue[slot].length);
    });
  });

  it('has a drawing for every hat, pet and skin, and a fit for every hat', () => {
    HATS.forEach(hat => {
      expect(drawHat(anyPen(), hat.id)).toBe(true);
      expect(hatFit[hat.id]).toBeDefined();
    });
    PETS.forEach(pet => expect(drawPet(anyPen(), pet.id)).toBe(true));
    SKINS.forEach(skin => expect(drawSkin(anyPen(), skin.id, 202, 311)).toBe(true));
    expect(drawHat(anyPen(), 'nope')).toBe(false);
  });

  it('has a plate style for every name plate', () => {
    expect(Object.keys(nameplateStyles).sort()).toEqual(ids(NAMEPLATES).sort());
    expect(nameplateStyle('neon')).toMatchObject({ display: 'inline-block' });
    expect(nameplateStyle(undefined)).toEqual({});
    expect(nameplateStyle('nope')).toEqual({});
  });

  it('draws only real items from a profile', () => {
    expect(lookOf({ hat: 'witch', pet: 'dragon', visor: 'cyan', skin: 'x' })).toEqual({
      hat: 'witch',
      visor: 'cyan',
    });
    expect(lookOf(undefined)).toEqual({});
    expect(isCosmeticId('pet', 'bat')).toBe(true);
    expect(isCosmeticId('hat', 'bat')).toBe(false);
    expect(visorColour('cyan')).toBe(0x38d6ff);
    expect(visorColour(undefined)).toBeUndefined();
    expect(sameLook({ hat: 'witch' }, { hat: 'witch' })).toBe(true);
    expect(sameLook({ hat: 'witch' }, { hat: 'witch', pet: 'bat' })).toBe(false);
  });

  it('makes the same random numbers for the same seed, so a pattern never changes', () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    for (let i = 0; i < 20; i += 1) {
      const value = a();
      expect(value).toBe(b());
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe('Finding the helmet in a frame', () => {
  /** A 100 by 200 frame with a thin antenna, a wide dome from row 40 and a body below */
  function frame(lean = 0): Uint8ClampedArray {
    const px = new Uint8ClampedArray(100 * 200 * 4);
    const fill = (y: number, from: number, to: number) => {
      for (let x = from; x <= to; x += 1) px[(y * 100 + x) * 4 + 3] = 255;
    };
    for (let y = 10; y < 40; y += 1) fill(y, 49, 51);
    for (let y = 40; y < 100; y += 1) {
      const shift = Math.round(((70 - y) * lean) / 2);
      fill(y, 20 + shift, 80 + shift);
    }
    for (let y = 100; y < 200; y += 1) fill(y, 5, 95);
    return px;
  }

  it('skips the antenna and reports the dome, not the wider body below', () => {
    expect(measureHead(frame(), 100, 200)).toEqual({ x: 50, baseY: 40, width: 61, tilt: 0 });
  });

  it('measures which way the head leans', () => {
    expect(measureHead(frame(0.4), 100, 200)?.tilt).toBeGreaterThan(0);
    expect(measureHead(frame(-0.4), 100, 200)?.tilt).toBeLessThan(0);
  });

  it('finds nothing in an empty frame', () => {
    expect(measureHead(new Uint8ClampedArray(100 * 200 * 4), 100, 200)).toBeUndefined();
  });

  it('scales a hat by one number and never turns it further than the limit', () => {
    const spot = { x: 50, baseY: 40, width: 150, tilt: 1 };
    const place = hatPlacement(spot, 100, 0);
    expect(place).toEqual({ x: 50, y: 40, scale: 1.5, rotation: MAX_HAT_TURN });
    expect(hatPlacement({ ...spot, tilt: -1 }, 100, 0).rotation).toBe(-MAX_HAT_TURN);
    expect(hatPlacement({ ...spot, tilt: 0 }, 100, 10).y).toBe(55);
  });
});

describe('Finding the visor glass', () => {
  it('takes the amber glass and leaves ink, suit, helmet and highlight alone', () => {
    expect(visorAmount(252, 190, 90, 255)).toBeGreaterThan(0.9);
    expect(visorAmount(27, 23, 48, 255)).toBe(0);
    expect(visorAmount(209, 206, 217, 255)).toBe(0);
    expect(visorAmount(255, 250, 240, 255)).toBe(0);
    expect(visorAmount(90, 140, 230, 255)).toBe(0);
    expect(visorAmount(252, 190, 90, 0)).toBe(0);
  });

  it('fades with the glow around the glass', () => {
    const glass = visorAmount(250, 180, 80, 255);
    const glow = visorAmount(90, 60, 40, 255);
    expect(glow).toBeGreaterThan(0);
    expect(glow).toBeLessThan(glass);
  });
});

describe('A pet following its owner', () => {
  it('starts just beside its owner, inside their body, so never in a wall', () => {
    const pet = new PetFollower().step({ x: 500, y: 300 }, false, 16);
    expect(pet.x).toBe(500 - PET_START_BESIDE_PX);
    expect(pet.y).toBe(300);
  });

  it('walks the path its owner walked, round a corner instead of across it', () => {
    const follower = new PetFollower();
    follower.step({ x: 0, y: 0 }, false, 16);
    // the owner walks right along a corridor, then turns down round a corner
    for (let x = 4; x <= 200; x += 4) follower.step({ x, y: 0 }, false, 16);
    let pet = follower.step({ x: 200, y: 0 }, false, 16);
    for (let y = 4; y <= 200; y += 4) {
      pet = follower.step({ x: 200, y }, false, 16);
      // every spot the pet stands on is on the owner's path: on the corridor or below the corner
      expect(pet.y === 0 || Math.abs(pet.x - 200) < 1e-6).toBe(true);
    }
    expect(pet.moving).toBe(true);
  });

  it('catches up to its usual distance when its owner stops, then rests', () => {
    const follower = new PetFollower();
    follower.step({ x: 0, y: 0 }, false, 16);
    for (let x = 5; x <= 400; x += 5) follower.step({ x, y: 0 }, false, 16);
    let pet = follower.step({ x: 400, y: 0 }, false, 16);
    for (let i = 0; i < 200; i += 1) pet = follower.step({ x: 400, y: 0 }, false, 16);
    expect(pet.x).toBeCloseTo(400 - PET_BEHIND_PX, 0);
    expect(pet.moving).toBe(false);
    expect(pet.facing).toBe(1);
  });

  it('jumps to its owner after a teleport instead of running across the ship', () => {
    const follower = new PetFollower();
    follower.step({ x: 0, y: 0 }, false, 16);
    const pet = follower.step({ x: PET_SNAP_PX + 50, y: 0 }, true, 16);
    expect(pet.x).toBe(PET_SNAP_PX + 50 + PET_START_BESIDE_PX);
  });

  it('keeps only a short stretch of the path', () => {
    const trail = new OwnerTrail();
    trail.add({ x: 0, y: 0 }, false);
    for (let x = 10; x <= 5000; x += 10) trail.add({ x, y: 0 }, false);
    expect(trail.lengthPx).toBeLessThan(PET_BEHIND_PX * 4 + 20);
    expect(trail.spotBehind(PET_BEHIND_PX).x).toBeCloseTo(5000 - PET_BEHIND_PX);
  });

  it('is only ever lifted off the floor, never pushed into it', () => {
    for (let clockS = 0; clockS < 20; clockS += 0.3) {
      [true, false].forEach(moving => {
        expect(petLift({ x: 0, y: 0, facing: 1, clockS, moving })).toBeGreaterThanOrEqual(0);
      });
    }
  });
});

describe('Hats on the painted portraits', () => {
  it('fits every hat on every pose, scaled to that head', () => {
    (['handsOnHips', 'shrug', 'tumble'] as const).forEach(pose => {
      HATS.forEach(hat => {
        const css = hatCss(pose, hat.id);
        expect(css?.widthPercent).toBeCloseTo(
          (portraitHeads[pose].width / hatFit[hat.id].fitWidth) * 25600,
        );
        expect(css?.rotateDeg).toBe(portraitHeads[pose].turn);
      });
    });
    expect(hatCss('shrug', 'nope')).toBeUndefined();
  });
});

describe('Leaving room for a hat', () => {
  it('reserves nothing without a hat, and more for a taller hat', () => {
    expect(hatOverhang('handsOnHips', undefined)).toBe(0);
    expect(hatOverhang('handsOnHips', 'nope')).toBe(0);
    expect(hatOverhang('handsOnHips', 'witch')).toBeGreaterThan(
      hatOverhang('handsOnHips', 'beanie'),
    );
  });

  it('keeps every hat within the room the lobby and the wardrobe leave', () => {
    // the lobby keeps 9vh above crew that are 16vh tall, the wardrobe 124 px above 220 px
    HATS.forEach(hat => {
      expect(hatOverhang('handsOnHips', hat.id)).toBeLessThanOrEqual(9 / 16);
      expect(hatOverhang('handsOnHips', hat.id) * 220).toBeLessThanOrEqual(124);
    });
  });

  it('raises a name only by what a hat reaches above the antenna', () => {
    const place = { x: 100, y: 60, scale: 1, rotation: 0 };
    expect(hatRise(place, 200, 6)).toBe(146);
    expect(hatRise(place, 20, 6)).toBe(0);
  });
});

describe('Painted art listed in the manifest', () => {
  afterEach(() => setManifest({}));

  it('is used only for the ids listed, and only for real items', () => {
    expect(paintedArtUrl('hat', 'witch')).toBeUndefined();
    setManifest({ hats: ['witch', 'made-up'], pets: ['bat'] });
    expect(paintedArtUrl('hat', 'witch')).toBe('/assets/ui/cosmetics/hats/witch.png');
    expect(paintedArtUrl('pet', 'bat')).toBe('/assets/ui/cosmetics/pets/bat.png');
    expect(paintedArtUrl('hat', 'made-up')).toBeUndefined();
    expect(paintedArtUrl('hat', 'crown')).toBeUndefined();
  });

  it('survives a broken file', () => {
    [null, 3, 'x', { hats: 'witch' }].forEach(raw => {
      setManifest(raw);
      expect(paintedArtUrl('hat', 'witch')).toBeUndefined();
    });
  });
});

describe('The profile store with cosmetics', () => {
  it('keeps a pick, keeps the others, and takes one off again', () => {
    const store = new CrewProfileStore();
    store.setColour('p', 2);
    store.setCosmetic('p', 'hat', 'witch');
    store.setCosmetic('p', 'pet', 'bat');
    store.setDisplayName('p', 'Owl');
    expect(store.profileOf('p')).toEqual({
      colour: 2,
      hat: 'witch',
      pet: 'bat',
      displayName: 'Owl',
    });
    store.setCosmetic('p', 'hat', undefined);
    store.setDisplayName('p', '');
    expect(store.profileOf('p')).toEqual({ colour: 2, pet: 'bat' });
  });

  it('ignores an id that is not an item of that slot', () => {
    const store = new CrewProfileStore();
    store.setCosmetic('p', 'hat', 'bat');
    expect(store.profileOf('p')).toEqual({});
  });

  it('tells two profiles apart by their cosmetics', () => {
    expect(sameProfile({ hat: 'witch' }, { hat: 'witch' })).toBe(true);
    expect(sameProfile({ hat: 'witch' }, { hat: 'crown' })).toBe(false);
    expect(sameProfile({ hat: 'witch' }, {})).toBe(false);
  });
});

describe('Hats that wrap around the head', () => {
  it('puts the back of a brim behind the head, but never the crown above it', () => {
    const brim = hatWrap.witch;
    expect(isBehindHead(10, 200, brim)).toBe(true);
    expect(isBehindHead(246, 200, brim)).toBe(true);
    expect(isBehindHead(128, 200, brim)).toBe(false);
    expect(isBehindHead(10, 230, brim)).toBe(false);
    expect(isBehindHead(10, 100, brim)).toBe(false);
  });

  it('puts the whole back of the halo ring behind the antenna', () => {
    expect(isBehindHead(128, 120, hatWrap.halo)).toBe(true);
    expect(isBehindHead(128, 190, hatWrap.halo)).toBe(false);
  });

  it('only splits hats that are listed, and only real hats', () => {
    Object.keys(hatWrap).forEach(id => expect(isCosmeticId('hat', id)).toBe(true));
    expect(hatWrap.crown).toBeUndefined();
  });
});

describe('How a pet moves', () => {
  const states = [true, false].flatMap(moving =>
    [1, -1].flatMap(facing =>
      Array.from({ length: 60 }, (_unused, step) => ({
        x: 0,
        y: 0,
        facing: facing as 1 | -1,
        clockS: step * 0.37,
        moving,
      })),
    ),
  );

  it('gives the ghost a float, the bat a flight, and every other pet a hop', () => {
    expect(gaitOf('ghostling')).toBe('float');
    expect(gaitOf('bat')).toBe('fly');
    expect(gaitOf('blackcat')).toBe('hop');
  });

  it('never pushes a pet into the floor, and never leans it far', () => {
    (['hop', 'float', 'fly'] as const).forEach(gait =>
      states.forEach(state => {
        const pose = petPose(state, gait);
        expect(pose.lift).toBeGreaterThanOrEqual(0);
        expect(Math.abs(pose.lean)).toBeLessThanOrEqual(PET_MAX_LEAN + 0.05);
      }),
    );
  });

  it('keeps a flying pet above a floating one, and that above a resting hopper', () => {
    const resting = { x: 0, y: 0, facing: 1 as const, clockS: 0, moving: false };
    expect(petPose(resting, 'fly').lift).toBeGreaterThan(petPose(resting, 'float').lift);
    expect(petPose(resting, 'float').lift).toBeGreaterThan(petPose(resting, 'hop').lift);
  });

  it('leans a hopping pet into the way it travels', () => {
    const moving = { x: 0, y: 0, facing: 1 as const, clockS: Math.PI / 2, moving: true };
    expect(petPose(moving, 'hop').lean).toBeGreaterThan(0);
    expect(petPose({ ...moving, facing: -1 }, 'hop').lean).toBeLessThan(0);
  });
});

describe('A hat worn over the whole helmet', () => {
  it('hides the antenna for the pumpkin only', () => {
    expect(antennaCut('handsOnHips', 'pumpkin')).toBeGreaterThan(0);
    expect(antennaCut('handsOnHips', 'pumpkin')).toBeLessThan(portraitHeads.handsOnHips.y);
    expect(antennaCut('handsOnHips', 'witch')).toBe(0);
    expect(antennaCut('handsOnHips', undefined)).toBe(0);
  });

  it('cuts the frame at the top of the dome, above the hat anchor', () => {
    expect(domeTop({ x: 50, baseY: 40, width: 100, tilt: 0 })).toBe(30);
    expect(domeTop({ x: 50, baseY: 4, width: 100, tilt: 0 })).toBe(0);
  });
});

describe('A pet walk loop', () => {
  afterEach(() => setManifest({}));

  it('is used only for a real pet with a sensible number of frames', () => {
    setManifest({ petWalks: { blackcat: 8, dragon: 8, spider: 1, bat: 99, ghostling: 2.5 } });
    expect(petWalkOf('blackcat')).toEqual({
      url: '/assets/ui/cosmetics/pets/blackcat_walk.png',
      frames: 8,
    });
    ['dragon', 'spider', 'bat', 'ghostling', 'skullpup'].forEach(id =>
      expect(petWalkOf(id)).toBeUndefined(),
    );
  });

  it('holds the first frame while standing and loops while walking', () => {
    expect(walkFrame(0, 8)).toBe(0);
    expect(walkFrame(1 / WALK_FPS, 8)).toBe(1);
    expect(walkFrame(8 / WALK_FPS + 0.001, 8)).toBe(0);
    expect(walkFrame(3, 0)).toBe(0);
    // a legged pet steps slowly; a flyer or floater flaps at the full rate
    expect(loopFps('walk')).toBe(STEP_FPS);
    expect(loopFps('hop')).toBe(STEP_FPS);
    expect(loopFps('fly')).toBe(WALK_FPS);
    expect(walkFrame(1 / WALK_FPS, 4, STEP_FPS)).toBe(0);
    expect(walkFrame(1 / STEP_FPS + 0.001, 4, STEP_FPS)).toBe(1);
  });

  it('keeps a walking pet on the floor: the frames do the moving', () => {
    const moving = { x: 0, y: 0, facing: 1 as const, clockS: 1.3, moving: true };
    expect(petPose(moving, 'walk')).toEqual({ lift: 0, lean: 0 });
  });
});

describe('A pet cut into parts', () => {
  afterEach(() => setManifest({}));

  it('is used only for a real pet with a sensible number of feet', () => {
    setManifest({ petRigs: { pumpkinpal: { feet: [{}, {}] }, dragon: { feet: [{}] }, bat: {} } });
    expect(petRigOf('pumpkinpal')).toEqual({
      url: '/assets/ui/cosmetics/pets/pumpkinpal_rig.png',
      feet: 2,
    });
    expect(petRigOf('dragon')).toBeUndefined();
    expect(petRigOf('bat')).toBeUndefined();
  });

  it('lifts the feet in turn, never pushes one into the floor, and stands still at rest', () => {
    for (let phase = 0; phase < 12; phase += 0.4) {
      const a = footOffset(phase, 0, 1);
      const b = footOffset(phase, 1, 1);
      expect(a.lift).toBeGreaterThanOrEqual(0);
      expect(Math.min(a.lift, b.lift)).toBeLessThan(1e-9);
    }
    expect(footOffset(1.2, 0, 0)).toEqual({ lift: 0, reach: 0 });
  });

  it('steps in time with the distance travelled', () => {
    expect(stepPhaseFor(0, 60)).toBe(0);
    expect(stepPhaseFor(120, 60)).toBeCloseTo(2 * stepPhaseFor(60, 60));
  });
});
