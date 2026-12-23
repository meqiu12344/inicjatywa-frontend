'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const SOUND = 'ik:scanner:sound';
const VIBRATION = 'ik:scanner:vibration';

function enabled(key: string) {
  try { return window.localStorage.getItem(key) !== 'off'; } catch { return true; }
}

function remember(key: string, value: boolean) {
  try { window.localStorage.setItem(key, value ? 'on' : 'off'); } catch { /* Tylko na czas sesji. */ }
}

function audioConstructor() {
  return window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
}

// Krótki wysoki sygnał oznacza wejście, dwa średnie kontrolę, długi niski odmowę.
const success = { frequency: 940, duration: 0.11, vibration: 80 };
const documentCheck = { frequency: 620, duration: 0.085, vibration: [65, 65, 65] };
const rejection = { frequency: 215, duration: 0.31, vibration: 300 };

function play(context: AudioContext, signal: typeof success | typeof documentCheck) {
  const tone = context.createOscillator();
  const volume = context.createGain();
  tone.frequency.value = signal.frequency;
  tone.connect(volume);
  volume.connect(context.destination);
  const start = context.currentTime;
  const offsets = signal === documentCheck ? [0, 0.15] : [0];
  for (const offset of offsets) {
    const time = start + offset;
    volume.gain.setValueAtTime(0, time);
    volume.gain.linearRampToValueAtTime(0.13, time + 0.006);
    volume.gain.setValueAtTime(0.13, time + signal.duration - 0.018);
    volume.gain.linearRampToValueAtTime(0, time + signal.duration);
  }
  tone.onended = () => { tone.disconnect(); volume.disconnect(); };
  tone.start(start);
  tone.stop(start + offsets[offsets.length - 1] + signal.duration);
  return () => volume.disconnect();
}

export function useScanFeedback(active: boolean, phase: string) {
  const [sound, setSound] = useState(true);
  const [vibration, setVibration] = useState(true);
  const [soundReady, setSoundReady] = useState(false);
  const [soundSupported, setSoundSupported] = useState(false);
  const [vibrationSupported, setVibrationSupported] = useState(false);
  const context = useRef<AudioContext | null>(null);
  const mute = useRef<(() => void) | null>(null);
  const vibrating = useRef(false);
  const previous = useRef({ active, phase });

  const stopVibration = useCallback(() => {
    if (!vibrating.current) return;
    vibrating.current = false;
    try { navigator.vibrate(0); } catch { /* Opcjonalny sygnał. */ }
  }, []);

  const closeAudio = useCallback(() => {
    const current = context.current;
    context.current = null;
    mute.current?.();
    mute.current = null;
    if (!current) return;
    current.onstatechange = null;
    try { void current.close().catch(() => {}); } catch { /* Kontekst już zamknięty. */ }
  }, []);

  // Uruchamiaj audio wyłącznie w ramach gestu (także przy parowaniu telefonu).
  // Wznowienie kontekstu nie odtwarza poprzedniego wyniku.
  const unlock = useCallback(() => {
    if (document.hidden || context.current?.state === 'running') return;
    try {
      const Audio = audioConstructor();
      if (!Audio) return;
      const audio = context.current ?? new Audio();
      context.current = audio;
      const update = () => {
        if (context.current !== audio) return;
        if (audio.state === 'closed') context.current = null;
        setSoundReady(audio.state === 'running');
      };
      audio.onstatechange = update;
      update();
      if (audio.state !== 'running') void audio.resume().then(update, update);
    } catch { setSoundReady(false); }
  }, []);

  useEffect(() => {
    setSoundSupported(!!audioConstructor());
    setVibrationSupported(typeof navigator.vibrate === 'function');
    setSound(enabled(SOUND));
    setVibration(enabled(VIBRATION));
    const stop = () => { closeAudio(); stopVibration(); setSoundReady(false); };
    const visibility = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', stop);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', stop);
      closeAudio();
      stopVibration();
    };
  }, [closeAudio, stopVibration]);

  useEffect(() => {
    if (!sound || !soundSupported || soundReady) return;
    const gestures = ['pointerup', 'keydown', 'click'];
    gestures.forEach(name => window.addEventListener(name, unlock, true));
    return () => gestures.forEach(name => window.removeEventListener(name, unlock, true));
  }, [sound, soundSupported, soundReady, unlock]);

  useEffect(() => {
    const last = previous.current;
    previous.current = { active, phase };
    if (!active && last.active) {
      closeAudio();
      stopVibration();
      setSoundReady(false);
    }
    if (!active || !last.active || phase === last.phase || document.hidden) return;
    const signal = phase === 'success' ? success : phase === 'document' ? documentCheck
      : phase === 'error' || phase === 'denied' ? rejection : null;
    if (!signal) return;
    if (vibration && vibrationSupported) {
      try { vibrating.current = navigator.vibrate(signal.vibration); } catch { /* Np. brak uprawnień. */ }
    }
    const audio = context.current;
    if (sound && audio?.state === 'running') {
      try {
        mute.current?.();
        mute.current = play(audio, signal);
      } catch { /* Sygnał nigdy nie blokuje obsługi biletu. */ }
    }
  }, [active, phase, sound, vibration, vibrationSupported, closeAudio, stopVibration]);

  const toggleSound = () => {
    remember(SOUND, !sound);
    setSound(!sound);
    if (sound) { closeAudio(); setSoundReady(false); } else unlock();
  };
  const toggleVibration = () => {
    remember(VIBRATION, !vibration);
    setVibration(!vibration);
    if (vibration) stopVibration();
  };
  return {
    sound, vibration, toggleSound, toggleVibration, soundSupported, vibrationSupported, soundReady,
    activateSound: () => { if (sound) unlock(); },
  };
}
