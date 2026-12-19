// A local, explicitly simulated buzzer for the browser demo. It is never used
// for a connected device: the ESP32 remains responsible for a real buzzer.
let audioContext = null;
let masterGain = null;
let pulseTimer = null;
let desiredActive = false;
const activeSources = new Set();

function ensureAudioContext() {
  if (typeof window === "undefined") return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  try {
    if (!audioContext || audioContext.state === "closed") {
      audioContext = new AudioContextClass();
      masterGain = audioContext.createGain();
      masterGain.gain.value = 0.12;
      masterGain.connect(audioContext.destination);
    }
    return audioContext;
  } catch {
    return null;
  }
}

function stopPulses() {
  if (pulseTimer !== null) {
    window.clearInterval(pulseTimer);
    pulseTimer = null;
  }
  activeSources.forEach((source) => {
    try { source.stop(); } catch { /* already stopped */ }
  });
  activeSources.clear();
}

function playPulse() {
  if (!desiredActive || !audioContext || audioContext.state !== "running") return;
  const start = audioContext.currentTime;
  // Two short tones make the simulated alarm audible without being a continuous
  // tone that could be mistaken for a real security alert.
  [0, 0.24].forEach((offset, index) => {
    const oscillator = audioContext.createOscillator();
    const envelope = audioContext.createGain();
    const at = start + offset;
    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(index === 0 ? 880 : 660, at);
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.exponentialRampToValueAtTime(1, at + 0.015);
    envelope.gain.setValueAtTime(1, at + 0.15);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + 0.21);
    oscillator.connect(envelope);
    envelope.connect(masterGain);
    activeSources.add(oscillator);
    oscillator.onended = () => {
      activeSources.delete(oscillator);
      oscillator.disconnect();
      envelope.disconnect();
    };
    oscillator.start(at);
    oscillator.stop(at + 0.22);
  });
}

function startPulses() {
  if (pulseTimer !== null || !desiredActive || !audioContext || audioContext.state !== "running") return;
  playPulse();
  pulseTimer = window.setInterval(playPulse, 1200);
}

function resumeAndStart() {
  const context = ensureAudioContext();
  if (!context) return;
  if (context.state === "suspended") {
    context.resume()
      .then(() => { if (desiredActive) startPulses(); })
      .catch(() => { /* A later user gesture can unlock audio. */ });
  } else if (context.state === "running") {
    startPulses();
  }
}

// Call this synchronously from a click before awaiting the demo command.
export function primeDemoAlarmAudio() {
  const context = ensureAudioContext();
  if (!context) return Promise.resolve(false);
  if (context.state === "suspended") {
    return context.resume().then(() => true).catch(() => false);
  }
  return Promise.resolve(context.state === "running");
}

export function setDemoAlarmActive(active) {
  desiredActive = Boolean(active);
  stopPulses();
  if (desiredActive) resumeAndStart();
}

export function stopDemoAlarmAudio() {
  desiredActive = false;
  stopPulses();
}
