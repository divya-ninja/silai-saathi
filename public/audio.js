/*
 * Silai Saathi — microphone helpers.
 *  MicSession: opens the mic with noise suppression, draws a live level meter,
 *  detects end of speech (silence), and can record 16 kHz mono WAV for the
 *  Wispr Flow API.
 */
(function (root) {
  'use strict';

  const SILENCE_RMS = 0.012; // below this counts as silence
  const SPEECH_RMS = 0.025;  // above this counts as speech
  const END_SILENCE_MS = 1400;
  const MAX_MS = 45000;

  class MicSession {
    constructor(opts) {
      this.canvas = opts.canvas;
      this.record = !!opts.record;
      this.onAutoStop = opts.onAutoStop || (() => {});
      this.chunks = [];
      this.maxRms = 0;
      this.hadSpeech = false;
      this.lastLoud = 0;
      this.started = 0;
      this.stopped = false;
    }

    async open() {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true, autoGainControl: true }
      });
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx();
      this.rate = this.ctx.sampleRate;
      this.src = this.ctx.createMediaStreamSource(this.stream);
      // Gentle high-pass to cut fan / sewing-machine rumble.
      this.hp = this.ctx.createBiquadFilter();
      this.hp.type = 'highpass';
      this.hp.frequency.value = 90;
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.src.connect(this.hp);
      this.hp.connect(this.analyser);
      if (this.record) {
        this.proc = this.ctx.createScriptProcessor(4096, 1, 1);
        this.proc.onaudioprocess = (e) => { if (!this.stopped) this.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
        this.hp.connect(this.proc);
        this.proc.connect(this.ctx.destination);
      }
      this.started = performance.now();
      this.lastLoud = this.started;
      this.tick();
      return this;
    }

    tick() {
      if (this.stopped) return;
      const buf = new Float32Array(this.analyser.fftSize);
      this.analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      this.maxRms = Math.max(this.maxRms, rms);
      const now = performance.now();
      if (rms > SPEECH_RMS) this.hadSpeech = true;
      if (rms > SILENCE_RMS) this.lastLoud = now;
      this.draw(rms);
      if (this.record && this.hadSpeech && now - this.lastLoud > END_SILENCE_MS) { this.onAutoStop('silence'); return; }
      if (now - this.started > MAX_MS) { this.onAutoStop('max'); return; }
      this.raf = requestAnimationFrame(() => this.tick());
    }

    draw(rms) {
      const c = this.canvas;
      if (!c) return;
      const g = c.getContext('2d');
      this.levels = (this.levels || new Array(32).fill(0)).slice(1);
      this.levels.push(Math.min(1, rms * 9));
      g.clearRect(0, 0, c.width, c.height);
      const w = c.width / this.levels.length;
      this.levels.forEach((v, i) => {
        const h = Math.max(2, v * c.height);
        g.fillStyle = v > 0.2 ? '#e8892b' : '#c9c2dc';
        g.fillRect(i * w + 1, (c.height - h) / 2, w - 2, h);
      });
    }

    async close() {
      this.stopped = true;
      cancelAnimationFrame(this.raf);
      try { this.proc && this.proc.disconnect(); } catch (e) { /* ignore */ }
      try { this.stream && this.stream.getTracks().forEach((t) => t.stop()); } catch (e) { /* ignore */ }
      try { this.ctx && (await this.ctx.close()); } catch (e) { /* ignore */ }
      if (this.canvas) this.canvas.getContext('2d').clearRect(0, 0, this.canvas.width, this.canvas.height);
    }

    // 16 kHz mono 16-bit PCM WAV, base64 encoded (what the Wispr Flow API expects).
    wavBase64() {
      const total = this.chunks.reduce((n, c) => n + c.length, 0);
      const input = new Float32Array(total);
      let off = 0;
      this.chunks.forEach((c) => { input.set(c, off); off += c.length; });
      const pcm = downsample(input, this.rate, 16000);
      const bytes = encodeWav(pcm, 16000);
      return { base64: toBase64(bytes), seconds: pcm.length / 16000 };
    }
  }

  function downsample(input, from, to) {
    if (from === to) return input;
    const ratio = from / to;
    const out = new Float32Array(Math.floor(input.length / ratio));
    for (let i = 0; i < out.length; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.floor((i + 1) * ratio));
      let s = 0;
      for (let j = start; j < end; j++) s += input[j];
      out[i] = s / Math.max(1, end - start);
    }
    return out;
  }

  function encodeWav(samples, rate) {
    const buf = new ArrayBuffer(44 + samples.length * 2);
    const v = new DataView(buf);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Uint8Array(buf);
  }

  function toBase64(bytes) {
    let bin = '';
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    return btoa(bin);
  }

  root.SilaiAudio = { MicSession, encodeWav, downsample, SILENCE_RMS, SPEECH_RMS };
})(typeof self !== 'undefined' ? self : this);
