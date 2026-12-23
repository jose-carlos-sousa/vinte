const KEY = 'vinte:sound';

export function isSoundOn(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

export function setSoundOn(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Private mode: the choice just does not persist.
  }
}

/** Two short rising notes for a correct answer. */
export function playDing(): void {
  if (!isSoundOn() || typeof AudioContext === 'undefined') return;
  const audio = new AudioContext();
  [660, 990].forEach((frequency, index) => {
    const start = audio.currentTime + index * 0.09;
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(0.12, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
    tone.connect(gain).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.2);
  });
  setTimeout(() => void audio.close(), 500);
}
