// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import O2KeypadEngine, { newO2Code, O2_CODE_LENGTH } from './O2KeypadEngine';

describe('newO2Code', () => {
  it('makes a code of five digits', () => {
    expect(newO2Code()).toMatch(/^[0-9]{5}$/);
    expect(O2_CODE_LENGTH).toBe(5);
    expect(newO2Code(() => 0.35)).toBe('33333');
  });
});

describe('O2KeypadEngine', () => {
  const code = () => '33333';

  it('accepts the right code', () => {
    const engine = new O2KeypadEngine(code);
    [...'33333'].forEach(digit => engine.press(digit));
    expect(engine.typed).toBe('33333');
    expect(engine.submit()).toBe(true);
    expect(engine.isComplete()).toBe(true);
  });

  it('clears what was typed after a wrong code', () => {
    const engine = new O2KeypadEngine(code);
    [...'12345'].forEach(digit => engine.press(digit));
    expect(engine.submit()).toBe(false);
    expect(engine.typed).toBe('');
    expect(engine.isComplete()).toBe(false);
  });

  it('stops at five digits, ignores anything that is not a digit, and can be cleared', () => {
    const engine = new O2KeypadEngine(code);
    [...'1234567'].forEach(digit => engine.press(digit));
    engine.press('OK');
    expect(engine.typed).toBe('12345');
    engine.clear();
    expect(engine.typed).toBe('');
  });

  it('shows both keypads the same code, which reopening never changes', () => {
    let sabotageCode = newO2Code(() => 0.7);
    const o2 = new O2KeypadEngine(() => sabotageCode);
    const admin = new O2KeypadEngine(() => sabotageCode);
    expect(o2.code).toBe(admin.code);
    o2.reset();
    admin.reset();
    expect(o2.code).toBe('77777');
    sabotageCode = newO2Code(() => 0.2);
    expect(o2.code).toBe('22222');
    expect(admin.code).toBe('22222');
  });
});
