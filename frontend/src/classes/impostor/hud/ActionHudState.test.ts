// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  ActionHudInput,
  KILL_RANGE_PX,
  REPORT_RANGE_PX,
  actionHudView,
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
    });
  });
});
