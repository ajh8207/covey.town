// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import DownloadDataEngine, { DOWNLOAD_DURATION_MS } from './DownloadDataEngine';

describe('DownloadDataEngine', () => {
  let now = 0;
  const clock = () => now;

  beforeEach(() => {
    now = 1000;
  });

  it('has no progress and is not running before it starts', () => {
    const engine = new DownloadDataEngine(clock);
    expect(engine.progress()).toBe(0);
    expect(engine.isRunning).toBe(false);
    expect(engine.isComplete()).toBe(false);
  });

  it('fills up with time once started, and finishes after the full duration', () => {
    const engine = new DownloadDataEngine(clock);
    expect(engine.start()).toBe(true);
    now += DOWNLOAD_DURATION_MS / 4;
    expect(engine.progress()).toBeCloseTo(0.25);
    expect(engine.isRunning).toBe(true);
    now += DOWNLOAD_DURATION_MS;
    expect(engine.progress()).toBe(1);
    expect(engine.isComplete()).toBe(true);
    expect(engine.isRunning).toBe(false);
  });

  it('does not restart when started twice', () => {
    const engine = new DownloadDataEngine(clock, 100);
    engine.start();
    now += 50;
    expect(engine.start()).toBe(false);
    expect(engine.progress()).toBeCloseTo(0.5);
  });

  it('starts over from nothing on reset', () => {
    const engine = new DownloadDataEngine(clock, 100);
    engine.start();
    now += 100;
    engine.reset();
    expect(engine.progress()).toBe(0);
    expect(engine.isComplete()).toBe(false);
    expect(engine.start()).toBe(true);
  });
});
