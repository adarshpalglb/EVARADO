export interface SongMixSpec {
  title: string;
  genre: string;
  bpm: number;
  keyRoot: string; // e.g. 'C', 'D', 'A', 'F#'
  scale: 'major' | 'minor';
  chords: number[][]; // 4 chords, each array of MIDI offsets from root
  durationSec: number;
  includeVocals: boolean;
  vocalGain?: number; // 0 to 1.4
  musicGain?: number; // 0 to 1.2
  vocalAudioBase64?: string | null;
  vocalMimeType?: string;
}

const NOTE_OFFSETS: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function getRootMidi(keyRoot: string, octave = 3): number {
  const clean = (keyRoot || 'C').trim();
  const semi = NOTE_OFFSETS[clean] ?? NOTE_OFFSETS[clean.charAt(0).toUpperCase()] ?? 0;
  return 12 * (octave + 1) + semi;
}

function createNoiseBuffer(ctx: BaseAudioContext, durationSec = 0.5): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function createReverbImpulse(ctx: BaseAudioContext, seconds = 1.6, decay = 2.6): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
  }
  return impulse;
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function scheduleKick(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  time: number,
  punch = 1.0,
  pitchStart = 140
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(pitchStart, time);
  osc.frequency.exponentialRampToValueAtTime(42, time + 0.14);
  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(0.65 * punch, time + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.34);
  osc.connect(gain).connect(dest);
  osc.start(time);
  osc.stop(time + 0.36);
}

function scheduleSnare(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  time: number,
  level = 0.28
) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1900, time);
  filter.Q.setValueAtTime(0.9, time);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(level, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
  noise.connect(filter).connect(gain).connect(dest);
  noise.start(time);
  noise.stop(time + 0.18);

  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(185, time);
  body.frequency.exponentialRampToValueAtTime(110, time + 0.08);
  bodyGain.gain.setValueAtTime(level * 0.65, time);
  bodyGain.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
  body.connect(bodyGain).connect(dest);
  body.start(time);
  body.stop(time + 0.11);
}

function scheduleHat(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  time: number,
  level = 0.08,
  dur = 0.055
) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(7200, time);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(level, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
  noise.connect(hp).connect(gain).connect(dest);
  noise.start(time);
  noise.stop(time + dur + 0.02);
}

function scheduleDholakPerc(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  time: number,
  tone = 260,
  level = 0.3
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(tone, time);
  osc.frequency.exponentialRampToValueAtTime(tone * 0.58, time + 0.13);
  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(level, time + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
  osc.connect(gain).connect(dest);
  osc.start(time);
  osc.stop(time + 0.2);
}

function schedulePadChord(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  midis: number[],
  startTime: number,
  duration: number,
  type: OscillatorType,
  cutoff: number,
  level: number
) {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(cutoff, startTime);
  filter.Q.setValueAtTime(0.7, startTime);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.linearRampToValueAtTime(level, startTime + Math.min(0.28, duration * 0.2));
  env.gain.setValueAtTime(level * 0.85, startTime + duration * 0.72);
  env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + 0.08);
  filter.connect(env).connect(dest);

  for (const m of midis) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(midiToFreq(m), startTime);
    osc.detune.setValueAtTime((Math.random() - 0.5) * 8, startTime);
    osc.connect(filter);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.12);
  }
}

function schedulePluck(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  midi: number,
  startTime: number,
  dur: number,
  level = 0.12,
  type: OscillatorType = 'triangle'
) {
  const osc = ctx.createOscillator();
  const lp = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(midiToFreq(midi), startTime);
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(3200, startTime);
  lp.frequency.exponentialRampToValueAtTime(650, startTime + dur);
  gain.gain.setValueAtTime(0.001, startTime);
  gain.gain.linearRampToValueAtTime(level, startTime + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);
  osc.connect(lp).connect(gain).connect(dest);
  osc.start(startTime);
  osc.stop(startTime + dur + 0.04);
}

function scheduleBass(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  midi: number,
  startTime: number,
  dur: number,
  level = 0.24,
  sub = false
) {
  const osc = ctx.createOscillator();
  const lp = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc.type = sub ? 'sine' : 'sawtooth';
  osc.frequency.setValueAtTime(midiToFreq(midi), startTime);
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(sub ? 180 : 380, startTime);
  gain.gain.setValueAtTime(0.001, startTime);
  gain.gain.linearRampToValueAtTime(level, startTime + 0.018);
  gain.gain.setValueAtTime(level * 0.85, startTime + dur * 0.7);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
  osc.connect(lp).connect(gain).connect(dest);
  osc.start(startTime);
  osc.stop(startTime + dur + 0.04);
}

function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) channels.push(buffer.getChannelData(c));

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i] || 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([out], { type: 'audio/wav' });
}

export async function renderSongToWav(spec: SongMixSpec): Promise<{
  blob: Blob;
  url: string;
  durationSec: number;
}> {
  const sampleRate = 44100;
  let vocalBuffer: AudioBuffer | null = null;

  if (spec.includeVocals && spec.vocalAudioBase64) {
    try {
      const tempCtx = new AudioContext();
      const rawBuf = base64ToArrayBuffer(spec.vocalAudioBase64);
      vocalBuffer = await tempCtx.decodeAudioData(rawBuf);
      await tempCtx.close();
    } catch {
      vocalBuffer = null;
    }
  }

  const vocalIntroPad = vocalBuffer ? 2.6 : 0;
  const vocalOutroPad = vocalBuffer ? 3.2 : 0;
  const targetDuration = Math.min(
    120,
    Math.max(
      spec.durationSec,
      vocalBuffer ? Math.ceil(vocalBuffer.duration + vocalIntroPad + vocalOutroPad) : spec.durationSec
    )
  );

  const ctx = new OfflineAudioContext(2, Math.floor(sampleRate * targetDuration), sampleRate);
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.001, 0);
  master.gain.linearRampToValueAtTime(0.88, 0.8);
  master.gain.setValueAtTime(0.88, Math.max(1, targetDuration - 2.4));
  master.gain.exponentialRampToValueAtTime(0.001, targetDuration);

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.setValueAtTime(-14, 0);
  comp.knee.setValueAtTime(18, 0);
  comp.ratio.setValueAtTime(3.2, 0);
  comp.attack.setValueAtTime(0.01, 0);
  comp.release.setValueAtTime(0.22, 0);
  comp.connect(master).connect(ctx.destination);

  const musicBus = ctx.createGain();
  musicBus.gain.setValueAtTime(
    (spec.musicGain ?? (vocalBuffer ? 0.56 : 0.88)),
    0
  );
  musicBus.connect(comp);

  // Subtle shared stereo reverb
  const reverb = ctx.createConvolver();
  reverb.buffer = createReverbImpulse(ctx, 1.5, 2.5);
  const reverbSend = ctx.createGain();
  reverbSend.gain.setValueAtTime(0.22, 0);
  reverb.connect(reverbSend).connect(comp);
  musicBus.connect(reverb);

  const noiseBuf = createNoiseBuffer(ctx, 0.45);
  const g = spec.genre.toLowerCase();
  const isLoFi = g.includes('lo-fi') || g.includes('lofi');
  const isPunjabi = g.includes('punjabi') || g.includes('bhangra');
  const isHipHop = g.includes('hip-hop') || g.includes('rap');
  const isDevotional = g.includes('devotional') || g.includes('bhajan');
  const isAcoustic = g.includes('acoustic') || g.includes('indie');
  const isCinematic = g.includes('cinematic') || g.includes('bgm');
  const isPop = g.includes('pop');

  const safeBpm = Math.max(66, Math.min(148, spec.bpm || 96));
  const beatDur = 60 / safeBpm;
  const barDur = beatDur * 4;
  const totalBars = Math.ceil(targetDuration / barDur);
  const rootMidi = getRootMidi(spec.keyRoot, 3);
  const chordProg =
    Array.isArray(spec.chords) && spec.chords.length >= 2
      ? spec.chords
      : spec.scale === 'minor'
        ? [
            [0, 3, 7, 10],
            [8, 12, 15, 19],
            [3, 7, 10, 14],
            [10, 14, 17, 22],
          ]
        : [
            [0, 4, 7, 11],
            [9, 12, 16, 19],
            [5, 9, 12, 16],
            [7, 11, 14, 17],
          ];

  for (let bar = 0; bar < totalBars; bar++) {
    const t0 = bar * barDur;
    if (t0 >= targetDuration - 0.1) break;
    const chordOffsets = chordProg[bar % chordProg.length];
    const chordMidis = chordOffsets.map((o) => rootMidi + o);
    const bassMidi = rootMidi - 12 + (chordOffsets[0] || 0);
    const isIntro = bar < 1;
    const isOutro = bar >= totalBars - 1;

    // 1. Chords / Pad / Guitar
    const padType: OscillatorType = isLoFi
      ? 'triangle'
      : isPop
        ? 'sawtooth'
        : isCinematic
          ? 'sawtooth'
          : isDevotional
            ? 'sine'
            : 'triangle';
    const padCut = isLoFi ? 920 : isPop ? 2100 : isCinematic ? 1400 : 1250;
    const padLvl = isPop ? 0.06 : isCinematic ? 0.085 : 0.09;
    schedulePadChord(ctx, musicBus, chordMidis, t0, barDur * 0.98, padType, padCut, padLvl);

    // Devotional warm drone
    if (isDevotional) {
      schedulePadChord(ctx, musicBus, [rootMidi - 12, rootMidi - 5, rootMidi], t0, barDur * 1.02, 'sine', 900, 0.08);
    }

    // 2. Arpeggio / Acoustic Pluck / Hook
    if (!isCinematic) {
      const steps = isPunjabi || isPop ? 8 : isAcoustic ? 8 : 4;
      for (let s = 0; s < steps; s++) {
        const noteMidi = chordMidis[s % chordMidis.length] + (s % 4 === 3 ? 12 : 0);
        const st = t0 + (s * barDur) / steps;
        if (st >= targetDuration - 0.08) break;
        const pluckLvl = isAcoustic ? 0.11 : isPunjabi ? 0.095 : isDevotional ? 0.075 : 0.07;
        schedulePluck(
          ctx,
          musicBus,
          noteMidi,
          st,
          beatDur * (isAcoustic ? 0.9 : 0.58),
          pluckLvl,
          isPunjabi || isPop ? 'triangle' : 'sine'
        );
      }
    }

    // 3. Bassline
    if (isHipHop) {
      scheduleBass(ctx, musicBus, bassMidi, t0, beatDur * 1.7, 0.34, true);
      scheduleBass(ctx, musicBus, bassMidi, t0 + beatDur * 2.5, beatDur * 1.2, 0.28, true);
    } else if (isPunjabi || isPop) {
      for (let b = 0; b < 4; b++) {
        scheduleBass(ctx, musicBus, bassMidi, t0 + b * beatDur, beatDur * 0.72, 0.22, isPop);
      }
    } else if (!isDevotional) {
      scheduleBass(ctx, musicBus, bassMidi, t0, barDur * 0.85, 0.19, true);
    }

    // 4. Drums & Percussion
    if (!isIntro && !isOutro) {
      if (isPunjabi) {
        scheduleKick(ctx, musicBus, t0, 1.0, 150);
        scheduleDholakPerc(ctx, musicBus, t0 + beatDur * 0.5, 290, 0.3);
        scheduleDholakPerc(ctx, musicBus, t0 + beatDur * 1.0, 210, 0.34);
        scheduleDholakPerc(ctx, musicBus, t0 + beatDur * 1.75, 310, 0.26);
        scheduleKick(ctx, musicBus, t0 + beatDur * 2.0, 1.05, 145);
        scheduleDholakPerc(ctx, musicBus, t0 + beatDur * 2.5, 290, 0.28);
        scheduleSnare(ctx, musicBus, noiseBuf, t0 + beatDur * 3.0, 0.24);
        scheduleDholakPerc(ctx, musicBus, t0 + beatDur * 3.5, 240, 0.28);
        for (let h = 0; h < 8; h++) {
          scheduleHat(ctx, musicBus, noiseBuf, t0 + h * (beatDur / 2), 0.06);
        }
      } else if (isHipHop) {
        scheduleKick(ctx, musicBus, t0, 1.05, 130);
        scheduleKick(ctx, musicBus, t0 + beatDur * 2.25, 0.8, 125);
        scheduleSnare(ctx, musicBus, noiseBuf, t0 + beatDur * 1.0, 0.28);
        scheduleSnare(ctx, musicBus, noiseBuf, t0 + beatDur * 3.0, 0.3);
        for (let h = 0; h < 8; h++) {
          const swing = h % 2 === 1 ? 0.015 : 0;
          scheduleHat(ctx, musicBus, noiseBuf, t0 + h * (beatDur / 2) + swing, h % 2 === 0 ? 0.07 : 0.05);
        }
      } else if (isLoFi) {
        scheduleKick(ctx, musicBus, t0, 0.72, 118);
        scheduleKick(ctx, musicBus, t0 + beatDur * 2.5, 0.62, 110);
        scheduleSnare(ctx, musicBus, noiseBuf, t0 + beatDur * 1.0, 0.16);
        scheduleSnare(ctx, musicBus, noiseBuf, t0 + beatDur * 3.0, 0.18);
        for (let h = 0; h < 4; h++) {
          scheduleHat(ctx, musicBus, noiseBuf, t0 + h * beatDur + beatDur * 0.52, 0.045, 0.045);
        }
      } else if (isPop) {
        for (let b = 0; b < 4; b++) {
          scheduleKick(ctx, musicBus, t0 + b * beatDur, 0.9, 140);
          if (b === 1 || b === 3) scheduleSnare(ctx, musicBus, noiseBuf, t0 + b * beatDur, 0.25);
          scheduleHat(ctx, musicBus, noiseBuf, t0 + b * beatDur + beatDur * 0.5, 0.075);
        }
      } else if (isDevotional) {
        scheduleDholakPerc(ctx, musicBus, t0, 195, 0.22);
        scheduleDholakPerc(ctx, musicBus, t0 + beatDur * 1.5, 290, 0.16);
        scheduleDholakPerc(ctx, musicBus, t0 + beatDur * 2.0, 210, 0.2);
        scheduleHat(ctx, musicBus, noiseBuf, t0 + beatDur * 3.0, 0.06, 0.14);
      } else if (isCinematic) {
        scheduleKick(ctx, musicBus, t0, 0.9, 105);
        if (bar % 2 === 1) scheduleKick(ctx, musicBus, t0 + beatDur * 3.0, 0.65, 96);
      } else {
        // Bollywood Romantic / Acoustic Indie gentle groove
        scheduleKick(ctx, musicBus, t0, 0.72, 128);
        scheduleDholakPerc(ctx, musicBus, t0 + beatDur * 1.0, 260, 0.15);
        scheduleKick(ctx, musicBus, t0 + beatDur * 2.0, 0.65, 120);
        scheduleSnare(ctx, musicBus, noiseBuf, t0 + beatDur * 3.0, 0.15);
        for (let h = 0; h < 8; h++) {
          scheduleHat(ctx, musicBus, noiseBuf, t0 + h * (beatDur / 2), 0.035, 0.04);
        }
      }
    }
  }

  // 5. Layer crystal-clear Gemini TTS vocals smoothly on top
  if (vocalBuffer) {
    const vSrc = ctx.createBufferSource();
    vSrc.buffer = vocalBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(110, 0);

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.setValueAtTime(3200, 0);
    presence.Q.setValueAtTime(1.1, 0);
    presence.gain.setValueAtTime(3.0, 0);

    const vGain = ctx.createGain();
    vGain.gain.setValueAtTime(spec.vocalGain ?? 1.15, 0);

    const vRevSend = ctx.createGain();
    vRevSend.gain.setValueAtTime(0.18, 0);

    vSrc.connect(hp).connect(presence).connect(vGain);
    vGain.connect(comp);
    vGain.connect(reverb).connect(vRevSend);
    vSrc.start(vocalIntroPad);
  }

  const rendered = await ctx.startRendering();
  const blob = encodeAudioBufferToWav(rendered);
  const url = URL.createObjectURL(blob);
  return { blob, url, durationSec: rendered.duration };
}
