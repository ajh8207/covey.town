// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { PlayerLocation } from '../../types/CoveyTownSocket';
import MovementHeartbeat, { HEARTBEAT_INTERVAL_MS, HeartbeatTimer } from './MovementHeartbeat';

describe('MovementHeartbeat', () => {
  let send: jest.Mock<void, [PlayerLocation]>;
  let heartbeat: MovementHeartbeat;
  let location: PlayerLocation;
  const source = () => location;

  beforeEach(() => {
    jest.useFakeTimers();
    send = jest.fn();
    heartbeat = new MovementHeartbeat(send);
    location = { x: 10, y: 20, rotation: 'right', moving: true };
  });

  afterEach(() => {
    heartbeat.stop();
    jest.useRealTimers();
  });

  it('Sends every 100 ms while running and moving', () => {
    expect(HEARTBEAT_INTERVAL_MS).toBe(100);
    heartbeat.start(source);
    expect(send).not.toHaveBeenCalled();
    jest.advanceTimersByTime(99);
    expect(send).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(send).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(400);
    expect(send).toHaveBeenCalledTimes(5);
  });
  it('Sends the newest location on each tick, as a copy', () => {
    heartbeat.start(source);
    jest.advanceTimersByTime(100);
    location = { ...location, x: 27 };
    jest.advanceTimersByTime(100);
    expect(send.mock.calls.map(([sent]) => sent.x)).toEqual([10, 27]);
    expect(send.mock.calls[1][0]).not.toBe(location);
  });
  it('Sends nothing while the player stands still, and resumes when they walk', () => {
    location = { ...location, moving: false };
    heartbeat.start(source);
    jest.advanceTimersByTime(500);
    expect(send).not.toHaveBeenCalled();
    location = { ...location, moving: true };
    jest.advanceTimersByTime(100);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('Sends nothing when there is no location yet', () => {
    heartbeat.start(() => undefined);
    jest.advanceTimersByTime(500);
    expect(send).not.toHaveBeenCalled();
  });
  it('Sends nothing before it is started', () => {
    jest.advanceTimersByTime(500);
    expect(send).not.toHaveBeenCalled();
    expect(heartbeat.isRunning).toBe(false);
  });
  it('Stops sending after stop, and leaves no timer behind', () => {
    heartbeat.start(source);
    expect(jest.getTimerCount()).toBe(1);
    jest.advanceTimersByTime(100);
    heartbeat.stop();
    expect(heartbeat.isRunning).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
    jest.advanceTimersByTime(1000);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('Starts only one timer when started twice, and uses the newer location source', () => {
    heartbeat.start(source);
    heartbeat.start(() => ({ ...location, x: 99 }));
    expect(jest.getTimerCount()).toBe(1);
    jest.advanceTimersByTime(100);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].x).toBe(99);
  });
  it('Can be stopped twice, and started again after a stop', () => {
    heartbeat.start(source);
    heartbeat.stop();
    expect(() => heartbeat.stop()).not.toThrow();
    heartbeat.start(source);
    expect(heartbeat.isRunning).toBe(true);
    expect(jest.getTimerCount()).toBe(1);
    jest.advanceTimersByTime(100);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('Uses the timer and interval it is given', () => {
    const timer: jest.Mocked<HeartbeatTimer> = {
      setInterval: jest.fn<unknown, [() => void, number]>(() => 'handle'),
      clearInterval: jest.fn(),
    };
    const custom = new MovementHeartbeat(send, timer, 250);
    custom.start(source);
    custom.start(source);
    expect(timer.setInterval).toHaveBeenCalledTimes(1);
    expect(timer.setInterval).toHaveBeenCalledWith(expect.any(Function), 250);
    timer.setInterval.mock.calls[0][0]();
    expect(send).toHaveBeenCalledWith(location);
    custom.stop();
    expect(timer.clearInterval).toHaveBeenCalledWith('handle');
  });
});
