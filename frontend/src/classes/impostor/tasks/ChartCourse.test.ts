// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { CHART_MAX_STEP, CHART_ROWS, closestOnLine, courseRows } from './ChartCourse';

describe('courseRows', () => {
  it('always stays on the grid and moves one or two rows each step', () => {
    for (let run = 0; run < 200; run += 1) {
      const rows = courseRows(5);
      expect(rows).toHaveLength(5);
      rows.forEach((row, i) => {
        expect(row).toBeGreaterThanOrEqual(0);
        expect(row).toBeLessThan(CHART_ROWS);
        if (i > 0) {
          const step = Math.abs(row - rows[i - 1]);
          expect(step).toBeGreaterThanOrEqual(1);
          expect(step).toBeLessThanOrEqual(CHART_MAX_STEP);
        }
      });
    }
  });

  it('uses the random source it is given', () => {
    expect(courseRows(3, () => 0)).toEqual(courseRows(3, () => 0));
  });
});

describe('closestOnLine', () => {
  const from = { x: 0, y: 0 };
  const to = { x: 100, y: 0 };

  it('drops a point straight onto the line', () => {
    expect(closestOnLine({ x: 30, y: 80 }, from, to)).toEqual({ at: { x: 30, y: 0 }, along: 0.3 });
  });

  it('never goes past either end of the line', () => {
    expect(closestOnLine({ x: -50, y: 10 }, from, to).at).toEqual(from);
    expect(closestOnLine({ x: 500, y: -10 }, from, to).at).toEqual(to);
    expect(closestOnLine({ x: 500, y: -10 }, from, to).along).toBe(1);
  });

  it('works on a slanted line and on a line of no length', () => {
    const { at } = closestOnLine({ x: 0, y: 100 }, { x: 0, y: 0 }, { x: 100, y: 100 });
    expect(at).toEqual({ x: 50, y: 50 });
    expect(closestOnLine({ x: 9, y: 9 }, from, from).at).toEqual(from);
  });
});
