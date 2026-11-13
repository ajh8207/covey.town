// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  FULLSCREEN_CLASS,
  isFullscreenKey,
  isPageScrollKey,
  isTypingTarget,
  syncFullscreenLayout,
  toggleGameFullscreen,
} from './gameFullscreen';

const press = (key: string, more: Partial<KeyboardEvent> = {}) => ({
  key,
  repeat: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  target: document.body as EventTarget,
  ...more,
});

/** Sets what the page reports as its full-screen element. */
function setFullscreenElement(element: Element | null): void {
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: element });
}

describe('isPageScrollKey', () => {
  const scrollKeys = [
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    ' ',
    'PageUp',
    'PageDown',
    'Home',
    'End',
  ];

  it.each(scrollKeys)('Stops %p while nothing is focused', key => {
    expect(isPageScrollKey(press(key))).toBe(true);
  });

  it.each(['w', 'e', 'Enter', 'Tab', 'Escape', 'f'])('Leaves %p alone', key => {
    expect(isPageScrollKey(press(key))).toBe(false);
  });

  it('Leaves every key to a text box', () => {
    const input = document.createElement('input');
    scrollKeys.forEach(key => expect(isPageScrollKey(press(key, { target: input }))).toBe(false));
  });

  it('Leaves Space to a focused button, but still stops the arrows there', () => {
    const button = document.createElement('button');
    expect(isPageScrollKey(press(' ', { target: button }))).toBe(false);
    expect(isPageScrollKey(press('ArrowDown', { target: button }))).toBe(true);
  });

  it('Leaves browser shortcuts alone', () => {
    expect(isPageScrollKey(press('ArrowLeft', { altKey: true }))).toBe(false);
    expect(isPageScrollKey(press('Home', { ctrlKey: true }))).toBe(false);
  });
});

describe('isFullscreenKey', () => {
  it('Takes a plain F, either case', () => {
    expect(isFullscreenKey(press('f'))).toBe(true);
    expect(isFullscreenKey(press('F'))).toBe(true);
  });

  it('Ignores other keys, held keys and shortcuts', () => {
    expect(isFullscreenKey(press('g'))).toBe(false);
    expect(isFullscreenKey(press('f', { repeat: true }))).toBe(false);
    expect(isFullscreenKey(press('f', { ctrlKey: true }))).toBe(false);
    expect(isFullscreenKey(press('f', { metaKey: true }))).toBe(false);
    expect(isFullscreenKey(press('f', { altKey: true }))).toBe(false);
  });

  it('Ignores F typed into the chat or any text box', () => {
    const input = document.createElement('input');
    const area = document.createElement('textarea');
    expect(isFullscreenKey(press('f', { target: input }))).toBe(false);
    expect(isFullscreenKey(press('f', { target: area }))).toBe(false);
  });
});

describe('isTypingTarget', () => {
  it('Knows text boxes from the rest of the page', () => {
    expect(isTypingTarget(document.createElement('input'))).toBe(true);
    expect(isTypingTarget(document.createElement('select'))).toBe(true);
    expect(isTypingTarget(document.createElement('canvas'))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe('toggleGameFullscreen', () => {
  afterEach(() => setFullscreenElement(null));

  it('Asks for full screen when the page is not', () => {
    const request = jest.fn(() => Promise.resolve());
    document.documentElement.requestFullscreen = request;
    setFullscreenElement(null);
    toggleGameFullscreen(document);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('Leaves full screen when the page is', () => {
    const exit = jest.fn(() => Promise.resolve());
    document.exitFullscreen = exit;
    setFullscreenElement(document.documentElement);
    toggleGameFullscreen(document);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('Does not throw when the browser refuses', async () => {
    document.documentElement.requestFullscreen = jest.fn(() => Promise.reject(new Error('no')));
    setFullscreenElement(null);
    expect(() => toggleGameFullscreen(document)).not.toThrow();
    await Promise.resolve();
  });
});

describe('syncFullscreenLayout', () => {
  afterEach(() => setFullscreenElement(null));

  it('Hides the side panel only while the page is full screen', () => {
    const app = document.createElement('div');
    setFullscreenElement(document.documentElement);
    syncFullscreenLayout(document, app);
    expect(app.classList.contains(FULLSCREEN_CLASS)).toBe(true);
    setFullscreenElement(null);
    syncFullscreenLayout(document, app);
    expect(app.classList.contains(FULLSCREEN_CLASS)).toBe(false);
  });
});
