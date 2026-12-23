/* Slosh: comic-book sound, on the same engine as Grout. Effects are synthesised here; the announcer comes from voice.js and the
   background track from music.js. */
const Sound = (() => {
  'use strict';
  let ctx, music, voice, echo, talking, band, hiss;
  const semis = (n) => 2 ** (n / 12);
  const BAND = 0.2; // background music level

  function ready() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const limit = ctx.createDynamicsCompressor();
      limit.threshold.value = -12; limit.ratio.value = 8; limit.attack.value = 0.003; limit.release.value = 0.18;
      const master = ctx.createGain(); master.gain.value = 0.8;
      // Last stop: rounds off any peak that slips past the limiter, so nothing can crackle
      const guard = ctx.createWaveShaper();
      guard.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = (i - 1024) / 1024, a = Math.abs(x); return Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35)); });
      limit.connect(master).connect(guard).connect(ctx.destination);
      music = ctx.createGain(); music.gain.value = 0.5; music.connect(limit);
      voice = ctx.createGain(); voice.gain.value = 1; voice.connect(limit);
      band = ctx.createGain(); band.gain.value = BAND; band.connect(master); // kept out of the limiter, so loud hits do not make it pump
      // A small, dry room: just enough tail that hits do not stop dead
      const hall = ctx.createBuffer(2, ctx.sampleRate * 0.7, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = hall.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.2; }
      echo = ctx.createGain();
      const room = ctx.createConvolver(), soften = ctx.createBiquadFilter(), level = ctx.createGain();
      room.buffer = hall; soften.type = 'lowpass'; soften.frequency.value = 4200; level.gain.value = 0.2;
      echo.connect(soften).connect(room).connect(level).connect(limit);
      unpackVoice();
    }
    // A sound that comes due off screen must not wake the music up
    if (ctx.state === 'suspended' && !window.document?.hidden) ctx.resume();
    return ctx.currentTime + 0.01;
  }

  // Attack, then either decay straight away or hold before releasing
  function shape(at, length, volume, { attack = 0.004, hold = 0, wet = 0.2 } = {}) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + attack);
    if (hold) gain.gain.linearRampToValueAtTime(volume * 0.75, at + Math.max(attack + 0.01, length * hold));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    gain.connect(music);
    if (wet) { const send = ctx.createGain(); send.gain.value = wet; gain.connect(send).connect(echo); }
    return gain;
  }

  function slide(at, from, to, length, volume, type = 'sine', options) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    osc.connect(shape(at, length, volume, options));
    osc.start(at); osc.stop(at + length + 0.02);
  }

  function noise(at, length, volume, from, to, type = 'bandpass', q = 1, options) {
    // One stretch of noise serves every effect; each starts somewhere different in it
    if (!hiss) {
      hiss = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
      const data = hiss.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
    src.buffer = hiss; src.loop = true; filter.type = type; filter.Q.value = q;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + length);
    src.connect(filter).connect(shape(at, length, volume, options));
    src.start(at, Math.random() * 3); src.stop(at + length);
  }

  // Brass section: detuned saws that scoop up to pitch, hold, and shake a little on long notes
  function brass(at, freqs, length, volume, bend = 1) {
    const filter = ctx.createBiquadFilter(), long = length > 0.35;
    filter.type = 'lowpass'; filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(600, at);
    filter.frequency.exponentialRampToValueAtTime(4800, at + 0.04);
    filter.frequency.exponentialRampToValueAtTime(long ? 2400 : 1600, at + length);
    filter.connect(shape(at, length, volume, { attack: 0.014, hold: long ? 0.6 : 0.5, wet: 0.35 }));
    let shakeOut;
    if (long) {
      const lfo = ctx.createOscillator(); shakeOut = ctx.createGain();
      lfo.frequency.value = 5.8; shakeOut.gain.setValueAtTime(0, at); shakeOut.gain.linearRampToValueAtTime(16, at + length * 0.6);
      lfo.connect(shakeOut); lfo.start(at); lfo.stop(at + length + 0.02);
    }
    for (const f of freqs) for (const detune of [-8, 8]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth'; osc.detune.value = detune;
      osc.frequency.setValueAtTime(f * 0.92, at);
      osc.frequency.exponentialRampToValueAtTime(f, at + 0.035);
      if (bend !== 1) osc.frequency.exponentialRampToValueAtTime(f * bend, at + length);
      if (shakeOut) shakeOut.connect(osc.detune);
      osc.connect(filter);
      osc.start(at); osc.stop(at + length + 0.02);
    }
  }
  const chord = (root) => [root / 2, root, root * semis(4), root * semis(7)];
  const drum = (at, volume = 0.9, length = 0.35) => { slide(at, 190, 62, length, volume); slide(at, 480, 150, 0.09, volume * 0.6, 'triangle'); };
  const crash = (at, length, volume) => { noise(at, length, volume, 9000, 4200, 'highpass', 0.6, { wet: 0.3 }); noise(at, length * 0.6, volume * 0.6, 5200, 1800, 'bandpass', 0.5); };
  // Notes as [when, semitones, length]
  const play = (at, root, volume, notes) => notes.forEach(([when, n, length]) => brass(at + when, chord(root * semis(n)), length, volume));

  // Fanfares grow as more of the level is sorted
  const FANFARE = [
    [[0, 0, 0.13], [0.14, 5, 0.7]],
    [[0, 0, 0.12], [0.13, 4, 0.14], [0.28, 7, 0.85]],
    [[0, 0, 0.11], [0.12, 4, 0.11], [0.24, 7, 0.14], [0.4, 12, 1]],
  ];
  // Struck glass: a clear note with the slightly-off overtones that make it glass and not a bell
  const glass = (at, f, length, volume) => { slide(at, f, f, length, volume, 'sine', { attack: 0.002, wet: 0.35 }); slide(at, f * 2.76, f * 2.76, length * 0.45, volume * 0.4, 'sine', { attack: 0.002, wet: 0.3 }); noise(at, 0.02, volume * 0.8, 7000, 5000, 'highpass'); };

  const effects = {
    tap: (t) => { slide(t, 900, 380, 0.09, 0.7, 'triangle', { wet: 0.12 }); noise(t, 0.04, 0.7, 3000, 1500); },
    lift: (t) => { glass(t, 1250, 0.22, 0.5); noise(t, 0.16, 0.8, 700, 3800, 'bandpass', 1.4, { attack: 0.04, wet: 0.15 }); },
    down: (t) => { glass(t, 940, 0.16, 0.45); slide(t, 220, 90, 0.14, 0.9); },
    nope: (t) => { glass(t, 620, 0.1, 0.5); glass(t + 0.09, 560, 0.12, 0.45); slide(t, 200, 90, 0.2, 0.8, 'triangle'); },
    // Glugs that rise in pitch as the bottle fills, over a wash of running water
    pour: (t, { length, from, to }) => {
      noise(t, length + 0.12, 1.5, 900 + from * 260, 1500 + to * 420, 'bandpass', 2.2, { attack: 0.05, hold: 0.8, wet: 0.2 });
      for (let at = 0, i = 0; at < length; at += 0.062 + (i % 3) * 0.013, i++) {
        const f = 210 + (from + (to - from) * (at / length)) * 105 + ((i * 5) % 4) * 26;
        slide(t + at, f, f * 1.7, 0.07, 1.05 - (i % 2) * 0.35, 'sine', { attack: 0.008, wet: 0.2 });
      }
    },
    // A cork popping in, then the band
    sorted: (t, { part }) => {
      slide(t, 260, 980, 0.07, 1.6, 'sine', { wet: 0.4 }); noise(t, 0.05, 1.3, 2600, 900, 'bandpass', 1.5); drum(t + 0.02, 1);
      const notes = FANFARE[Math.min(2, Math.floor(part * 3))];
      play(t + 0.1, 220 * semis(Math.round(part * 7)), 0.27, notes);
      const last = t + 0.1 + notes.at(-1)[0];
      drum(last, 0.8); crash(last, 0.8, 0.22);
    },
    hint: (t) => { [0, 4, 7].forEach((n, i) => slide(t + i * 0.07, 780 * semis(n), 785 * semis(n), 0.3, 0.6, 'triangle', { wet: 0.4 })); },
    bottle: (t) => { noise(t, 0.3, 1.6, 500, 5200, 'bandpass', 1.3, { attack: 0.08, wet: 0.3 }); glass(t + 0.22, 1050, 0.5, 0.7); drum(t + 0.22, 1.1); },
    lost: (t) => { slide(t, 460, 120, 0.6, 0.8, 'sawtooth', { wet: 0.35 }); noise(t, 0.45, 0.8, 1800, 260); },
    // The pool coming up over the board, and running out again
    flood: (t) => { noise(t, 1.5, 2.6, 260, 2600, 'bandpass', 0.9, { attack: 0.8, wet: 0.3 }); noise(t + 0.3, 1.2, 1, 3000, 6500, 'highpass', 0.6, { attack: 0.6 }); },
    drain: (t) => { noise(t, 0.85, 2.4, 2800, 240, 'bandpass', 1.1, { attack: 0.03, wet: 0.3 }); for (let i = 0; i < 6; i++) slide(t + 0.42 + i * 0.075, 420 - i * 38, 640 - i * 55, 0.07, 0.9, 'sine', { attack: 0.008, wet: 0.25 }); },
    win: (t) => {
      play(t, 233, 0.25, [[0, 0, 0.13], [0.15, 0, 0.13], [0.3, 0, 0.13], [0.45, 5, 0.3], [0.78, 3, 0.16], [0.96, 5, 0.16], [1.14, 12, 1.7]]);
      [0, 0.45, 0.78, 0.96, 1.14].forEach((d) => drum(t + d, 1));
      for (let i = 0; i < 8; i++) drum(t + 0.8 + i * 0.045, 0.25 + i * 0.06, 0.12);
      crash(t + 1.14, 1.9, 0.42);
    },
    end: (t) => {
      [[0, 0, 0.32], [0.34, -1, 0.32]].forEach(([d, n, l]) => brass(t + d, [220 * semis(n), 110 * semis(n), 261.6 * semis(n)], l, 0.28, 0.98));
      brass(t + 0.68, [220 * semis(-5), 110 * semis(-5), 261.6 * semis(-5)], 1.1, 0.3, 0.86);
      drum(t + 0.68, 1.2, 0.8);
    },
  };

  // ---- Announcer ----
  const lines = new Map();
  function bytesOf(text) {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text);
    const raw = atob(text), bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }
  // Unpacks his lines one at a time while the game is idle, so none holds up the move that needs it
  function unpackVoice() {
    const later = window.requestIdleCallback || ((job) => setTimeout(job, 50));
    const next = () => {
      if (typeof VOICE === 'undefined') return void setTimeout(next, 500); // still loading
      const name = Object.keys(VOICE.lines).find((n) => !lines.has(n));
      if (name) { line(name); later(next); }
    };
    later(next);
  }
  function line(name) {
    if (!lines.has(name)) {
      const bytes = bytesOf(VOICE.lines[name]), view = new DataView(bytes.buffer), buffer = ctx.createBuffer(1, bytes.length >> 1, VOICE.rate), data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = view.getInt16(i * 2, true) / 32768;
      lines.set(name, buffer);
    }
    return lines.get(name);
  }

  // Plays one line, clean and natural. A new line replaces one still being spoken.
  function say(name, delay = 0) {
    const from = ready() + delay, src = ctx.createBufferSource();
    try { talking?.stop(); } catch { /* already finished */ }
    talking = src;
    src.buffer = line(name);
    src.connect(voice); src.start(from);
    // Effects step back a little while he talks
    music.gain.cancelScheduledValues(from);
    music.gain.setTargetAtTime(0.3, from, 0.05);
    music.gain.setTargetAtTime(0.5, from + src.buffer.duration, 0.2);
    dip(from, src.buffer.duration);
  }

  // ---- Background music ----
  // The track repeats every 32 beats at 130 BPM. Looping between two matching points inside it avoids the
  // slivers of silence an MP3 has at each end.
  const LOOP = 5 * 32 * 60 / 130, LOOP_FROM = 6.92385;
  let wanted = false, song, tune, lowUntil = 0;

  function loadSong() {
    return song ||= new Promise((done, fail) => {
      if (window.MUSIC) return done();
      const script = document.createElement('script');
      script.src = 'music.js'; script.onload = done; script.onerror = fail;
      document.head.append(script);
    }).then(() => {
      const bytes = bytesOf(window.MUSIC);
      window.MUSIC = null; // decoded copy is all we need from here
      return ctx.decodeAudioData(bytes.buffer);
    });
  }

  async function setMusic(on) {
    wanted = on;
    if (!on) {
      if (tune) { const old = tune, t = ctx.currentTime; tune = null; old.fade.gain.setTargetAtTime(0, t, 0.08); old.src.stop(t + 0.5); }
      return;
    }
    ready();
    let buffer;
    try { buffer = await loadSong(); } catch { return; } // the game plays on without music
    if (!wanted || tune) return;
    const src = ctx.createBufferSource(), fade = ctx.createGain(), t = ctx.currentTime;
    src.buffer = buffer; src.loop = true; src.loopStart = LOOP_FROM; src.loopEnd = LOOP_FROM + LOOP;
    fade.gain.setValueAtTime(0, t); fade.gain.linearRampToValueAtTime(1, t + 1.2);
    src.connect(fade).connect(band); src.start(t);
    tune = { src, fade };
  }

  // The band drops back for fanfares and the announcer, then returns once the last of them is done
  function dip(from, length) {
    lowUntil = Math.max(lowUntil, from + length);
    band.gain.cancelScheduledValues(from);
    band.gain.setTargetAtTime(BAND * 0.35, from, 0.04);
    band.gain.setTargetAtTime(BAND, lowUntil, 0.35);
  }
  const DIPS = { sorted: () => 1.1, win: () => 2.8, end: () => 1.8 };

  // No music from a pocket: go silent whenever the game is off screen
  if (window.document) document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend() : ctx.resume(); });

  return {
    on: true, voiceOn: true,
    music: setMusic,
    play(name, detail) {
      if (!this.on) return;
      const t = ready() + (detail?.delay || 0);
      effects[name](t, detail);
      if (DIPS[name]) dip(t, DIPS[name](detail));
    },
    say(name, delay) { if (this.on && this.voiceOn && typeof VOICE !== 'undefined') say(name, delay); },
  };
})();
