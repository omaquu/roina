// One browser audio context; changing worlds replaces the entire sound graph.
export class AudioEngine {
  muted = false;
  voices = new Set();
  id = 0;
  beat = 0;
  start() {
    if (!window.AudioContext) return;
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext()),
        buf = (this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)),
        d = buf.getChannelData(0);
      for (let n = 0; n < d.length; n++) d[n] = 2 * Math.random() - 1;
      this.master = c.createGain();
      this.master.gain.value = this.muted ? 0 : 0.65;
      this.meter = c.createAnalyser();
      this.master
        .connect(c.createDynamicsCompressor())
        .connect(this.meter)
        .connect(c.destination);
      this.reset(this.id);
    }
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
  }
  reset(id = 0) {
    this.id = id;
    this.next = 0;
    this.beat = 0;
    this.duck = 0;
    this.speech = null;
    window.speechSynthesis?.cancel();
    for (const n of this.voices) {
      n.stop();
      n.disconnect();
    }
    this.voices.clear();
    const c = this.ctx;
    if (!c) return;
    for (const name of ["music", "fx", "air"]) {
      this[name]?.disconnect();
      this[name] = c.createGain();
      this[name].connect(this.master);
    }
    this.wind = c.createBiquadFilter();
    this.wind.type = "lowpass";
    this.wind.frequency.value = 290;
    let s = c.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    this.air.gain.value = 0.028;
    s.connect(this.wind).connect(this.air);
    this.voices.add(s);
    s.start();
  }
  toggle() {
    this.muted = !this.muted;
    if (this.master)
      this.master.gain.setTargetAtTime(
        this.muted ? 0 : 0.65,
        this.ctx.currentTime,
        0.015,
      );
    if (this.muted) window.speechSynthesis?.cancel();
  }
  say(text) {
    const speech = window.speechSynthesis;
    if (!this.ctx || this.muted || !speech || !text) return;
    const voice = speech
      .getVoices()
      .find((v) => v.localService && v.lang.startsWith("en"));
    if (!voice) return;
    const utter = new SpeechSynthesisUtterance(text);
    utter.voice = voice;
    utter.volume = 0.68;
    utter.rate = 0.96;
    this.duck = this.ctx.currentTime + Math.min(14, 0.5 + text.length * 0.066);
    speech.cancel();
    speech.speak(utter);
  }
  tone(
    freq,
    seconds = 0.2,
    volume = 0.1,
    type = "sine",
    pan = 0,
    end = freq,
    bus = this.fx,
    delay = 0,
  ) {
    const c = this.ctx;
    if (!c || this.muted || this.voices.size > 48) return;
    const t = c.currentTime + delay,
      src = type === "noise" ? c.createBufferSource() : c.createOscillator(),
      gain = c.createGain(),
      p = c.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    let output = src;
    if (type === "noise") {
      src.buffer = this.noise;
      output = c.createBiquadFilter();
      src.connect(output);
      output.type = "bandpass";
    } else src.type = type;
    output.frequency.setValueAtTime(Math.max(1, freq), t);
    output.frequency.exponentialRampToValueAtTime(
      Math.max(1, end),
      t + seconds,
    );
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + Math.min(0.01, seconds / 3));
    gain.gain.exponentialRampToValueAtTime(0.00001, t + seconds);
    output.connect(gain).connect(p).connect(bus);
    this.voices.add(src);
    src.onended = () => {
      this.voices.delete(src);
      src.disconnect();
      p.disconnect();
    };
    src.start(t);
    src.stop(t + seconds + 0.01);
  }
  sfx(name, pan = 0) {
    const n = (f, d, v, w = "sine", end = f, delay = 0) =>
      this.tone(f, d, v, w, pan, end, this.fx, delay);
    switch (name) {
      case "step":
        n(270 + Math.random() * 180, 0.13, 0.14, "noise", 90);
        break;
      case "jump":
        n(200, 0.27, 0.12, "triangle", 580);
        break;
      case "wind":
        n(500, 0.8, 0.2, "noise", 1700);
        break;
      case "shot":
      case "hit":
      case "boom":
        n(name === "shot" ? 3100 : 940, 0.3, 0.43, "noise", 120);
        n(144, name === "boom" ? 0.88 : 0.26, 0.24, "triangle", 36);
        break;
      case "alert":
      case "loss":
        n(212, 0.65, 0.085, "sawtooth", 67);
        break;
      case "chime":
      case "coin":
      case "win":
        [1, 1.5, 2, 2.5].forEach((a, i) =>
          n(
            a * (name === "coin" ? 560 : 370),
            0.88,
            0.085,
            "sine",
            a * (name === "coin" ? 560 : 370),
            i * 0.105,
          ),
        );
        break;
      default:
        n(720, 0.085, 0.065, "triangle", 400);
    }
  }
  update(intensity = 0.1) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.wind.frequency.value =
      250 + 100 * Math.sin(t * 0.38) + intensity * 130;
    this.music.gain.setTargetAtTime(t < this.duck ? 0.18 : 0.85, t, 0.12);
    if (t < this.next) return;
    const base = [110, 130.81, 98, 146.83, 87.31][this.id % 5],
      index = this.beat++ % 8;
    this.next = t + (intensity > 0.65 ? 0.55 : 1.13);
    let f = base * [1, 1.5, 2, 2.25, 1.5, 1.125, 2.5, 1.5][index];
    this.tone(f, 3, 0.038, "sine", 0.25 * Math.sin(t), f, this.music);
    if (index % 4 === 0)
      this.tone(base * 0.5, 4, 0.065, "sine", 0, base * 0.501, this.music);
    if (intensity > 0.45)
      this.tone(88, 0.32, 0.068, "triangle", 0, 44, this.music);
  }
  dispose() {
    this.reset();
    this.ctx?.close();
  }
}
