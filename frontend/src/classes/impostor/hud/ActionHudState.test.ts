// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  ActionHudInput,
  KILL_RANGE_PX,
  REPORT_RANGE_PX,
  VENT_COOLDOWN_SEC,
  actionHudView,
  cooldownLeft,
  nearestInRange,
} from './ActionHudState';

describe('ActionHudState', () => {
  describe('nearestInRange', () => {
    const at = (x: number, y: number) => ({ location: { x, y } });

    it('picks the closest candidate in range', () => {
      const near = at(10, 0);
      expect(nearestInRange({ x: 0, y: 0 }, [at(50, 0), near, at(100, 0)], 192)).toBe(near);
    });

    it('accepts exactly the range and refuses one pixel more', () => {
      expect(nearestInRange({ x: 0, y: 0 }, [at(192, 0)], 192)).toBeDefined();
      expect(nearestInRange({ x: 0, y: 0 }, [at(193, 0)], 192)).toBeUndefined();
    });

    it('returns undefined with no candidates', () => {
      expect(nearestInRange({ x: 0, y: 0 }, [], 192)).toBeUndefined();
    });

    it('never counts a bad position as in range', () => {
      expect(nearestInRange({ x: 0, y: 0 }, [at(NaN, 0)], 192)).toBeUndefined();
      expect(nearestInRange({ x: NaN, y: 0 }, [at(1, 0)], 192)).toBeUndefined();
    });

    it('uses the same range for kills and reports as the server', () => {
      expect(KILL_RANGE_PX).toBe(192);
      expect(REPORT_RANGE_PX).toBe(192);
    });
  });

  describe('actionHudView', () => {
    const startMs = 1_000_000;
    const base: ActionHudInput = {
      shipInView: true,
      alive: true,
      role: 'Impostor',
      killCooldownEndsAt: undefined,
      killCooldownSec: 20,
      nowMs: startMs,
      killTargetInRange: true,
      bodyInRange: true,
      shieldUsed: false,
      protectTargetInRange: false,
    };

    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    describe('the ghost shield (Protect)', () => {
      const ghost = { ...base, alive: false, role: 'Crewmate' as const };

      it('shows Protect only for a Crewmate ghost, lit with a living player in range', () => {
        expect(actionHudView(ghost).protect).toMatchObject({ shown: true, ready: false });
        const near = actionHudView({ ...ghost, protectTargetInRange: true });
        expect(near.protect).toMatchObject({ shown: true, ready: true });
        expect(near.kill.shown).toBe(false);
        expect(near.report.shown).toBe(false);
      });
      it('hides Protect once the shield is used, for the living, and for an Impostor ghost', () => {
        const used = { ...ghost, shieldUsed: true, protectTargetInRange: true };
        expect(actionHudView(used).protect.shown).toBe(false);
        expect(actionHudView({ ...base, role: 'Crewmate' }).protect.shown).toBe(false);
        const impostorGhost = { ...ghost, role: 'Impostor' as const };
        expect(actionHudView(impostorGhost).protect.shown).toBe(false);
      });
      it('hides Protect while something covers the ship', () => {
        expect(actionHudView({ ...ghost, shipInView: false }).protect.shown).toBe(false);
      });
    });

    it('lights both buttons for an Impostor off cooldown with everything in range', () => {
      const view = actionHudView(base);
      expect(view.kill).toEqual({
        shown: true,
        ready: true,
        cooldownFraction: 0,
        cooldownSeconds: 0,
      });
      expect(view.report.shown).toBe(true);
      expect(view.report.ready).toBe(true);
    });

    it('never shows Kill to a Crewmate, but still shows Report', () => {
      const view = actionHudView({ ...base, role: 'Crewmate' });
      expect(view.kill.shown).toBe(false);
      expect(view.kill.ready).toBe(false);
      expect(view.report.shown).toBe(true);
    });

    it.each([
      ['a ghost', { alive: false }],
      ['anything covering the ship', { shipInView: false }],
      ['a player with no role yet', { role: undefined }],
    ])('shows no buttons for %s', (_name, change) => {
      const view = actionHudView({ ...base, ...change });
      expect(view.kill.shown).toBe(false);
      expect(view.kill.ready).toBe(false);
      expect(view.report.shown).toBe(false);
      expect(view.report.ready).toBe(false);
    });

    it('greys Kill out with no target, and Report with no body', () => {
      const view = actionHudView({ ...base, killTargetInRange: false, bodyInRange: false });
      expect(view.kill).toMatchObject({ shown: true, ready: false });
      expect(view.report).toMatchObject({ shown: true, ready: false });
    });

    it('keeps Kill grey during the cooldown even with a target in range', () => {
      const view = actionHudView({ ...base, killCooldownEndsAt: startMs + 5000 });
      expect(view.kill.ready).toBe(false);
      expect(view.kill.cooldownFraction).toBeCloseTo(0.25);
      expect(view.kill.cooldownSeconds).toBe(5);
    });

    it('rounds the seconds left up, so it never shows 0 while still cooling', () => {
      const view = actionHudView({ ...base, killCooldownEndsAt: startMs + 100 });
      expect(view.kill.cooldownSeconds).toBe(1);
      expect(view.kill.ready).toBe(false);
    });

    it('lights Kill the moment the cooldown is over', () => {
      const view = actionHudView({ ...base, killCooldownEndsAt: startMs });
      expect(view.kill.ready).toBe(true);
      expect(view.kill.cooldownFraction).toBe(0);
      expect(view.kill.cooldownSeconds).toBe(0);
    });

    it('never fills the ring past full if the end time is further off than the setting', () => {
      const view = actionHudView({ ...base, killCooldownEndsAt: startMs + 90_000 });
      expect(view.kill.cooldownFraction).toBe(1);
    });

    it('does not divide by zero when the host sets no cooldown', () => {
      const view = actionHudView({
        ...base,
        killCooldownSec: 0,
        killCooldownEndsAt: startMs + 1000,
      });
      expect(view.kill.cooldownFraction).toBe(0);
      expect(view.kill.ready).toBe(true);
    });

    it('does not let a cooldown affect Report', () => {
      const view = actionHudView({ ...base, killCooldownEndsAt: startMs + 5000 });
      expect(view.report.ready).toBe(true);
      expect(view.report.cooldownFraction).toBe(0);
    });

    describe('vent button (DS-5)', () => {
      it('hides Vent when no vent is in range and shows it lit when in range', () => {
        const outOfRange = actionHudView({ ...base, ventInRange: false, inVent: false });
        expect(outOfRange.vent.shown).toBe(false);
        expect(outOfRange.vent.ready).toBe(false);

        const inRange = actionHudView({ ...base, ventInRange: true, inVent: false });
        expect(inRange.vent.shown).toBe(true);
        expect(inRange.vent.ready).toBe(true);
      });

      it('keeps Vent lit while inside a vent and disables Kill and Report', () => {
        const inside = actionHudView({ ...base, inVent: true });
        expect(inside.vent.shown).toBe(true);
        expect(inside.vent.ready).toBe(true);
        expect(inside.kill.ready).toBe(false);
        expect(inside.report.ready).toBe(false);
      });

      it('never shows Vent to Crewmates or ghosts', () => {
        const crewView = actionHudView({ ...base, role: 'Crewmate', ventInRange: true });
        expect(crewView.vent.shown).toBe(false);
        const ghostView = actionHudView({ ...base, alive: false, ventInRange: true });
        expect(ghostView.vent.shown).toBe(false);
      });

      // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
      describe('vent cooldown', () => {
        const fullMs = VENT_COOLDOWN_SEC * 1000;
        const cooling = { ...base, ventCooldownEndsAt: startMs + fullMs };

        it('uses the same cooldown as the server, 10 seconds', () => {
          expect(VENT_COOLDOWN_SEC).toBe(10);
        });

        it('greys Vent next to a vent while cooling, with a full ring and the seconds left', () => {
          const view = actionHudView({ ...cooling, ventInRange: true });
          expect(view.vent).toEqual({
            shown: true,
            ready: false,
            cooldownFraction: 1,
            cooldownSeconds: 10,
          });
        });

        it('keeps the countdown in sight after walking away from the vent', () => {
          const later = { ...cooling, ventInRange: false, nowMs: startMs + 2_500 };
          const view = actionHudView(later);
          expect(view.vent.shown).toBe(true);
          expect(view.vent.ready).toBe(false);
          expect(view.vent.cooldownFraction).toBeCloseTo(0.75);
          expect(view.vent.cooldownSeconds).toBe(8);
        });

        it('lights Vent again exactly when the cooldown ends, and hides it away from vents', () => {
          const over = { ...cooling, nowMs: startMs + fullMs };
          expect(actionHudView({ ...over, ventInRange: true }).vent).toMatchObject({
            shown: true,
            ready: true,
            cooldownFraction: 0,
            cooldownSeconds: 0,
          });
          expect(actionHudView({ ...over, ventInRange: false }).vent.shown).toBe(false);
        });

        it('never stops an Impostor inside a vent from getting out', () => {
          const inside = actionHudView({ ...cooling, inVent: true });
          expect(inside.vent).toMatchObject({ shown: true, ready: true, cooldownFraction: 0 });
        });

        it('never shows the vent cooldown to a Crewmate or a ghost', () => {
          expect(actionHudView({ ...cooling, role: 'Crewmate' }).vent.shown).toBe(false);
          expect(actionHudView({ ...cooling, alive: false }).vent.shown).toBe(false);
        });

        it('leaves the kill cooldown alone', () => {
          const view = actionHudView({ ...cooling, ventInRange: true });
          expect(view.kill).toMatchObject({ ready: true, cooldownFraction: 0 });
        });
      });

      describe('cooldownLeft', () => {
        it('is nothing with no end time, no length, or once over', () => {
          expect(cooldownLeft(undefined, 10, 5)).toEqual({ fraction: 0, seconds: 0 });
          expect(cooldownLeft(9_000, 0, 5)).toEqual({ fraction: 0, seconds: 0 });
          expect(cooldownLeft(9_000, 10, 9_000)).toEqual({ fraction: 0, seconds: 0 });
        });

        it('rounds the seconds up and never goes above a full ring', () => {
          expect(cooldownLeft(10_001, 10, 0)).toEqual({ fraction: 1, seconds: 11 });
          expect(cooldownLeft(1_000, 10, 999)).toEqual({ fraction: 0.0001, seconds: 1 });
        });
      });
    });
  });
});
