let audioCtx: AudioContext | null = null;
let osc: OscillatorNode | null = null;
let lfo: OscillatorNode | null = null;
let gainNode: GainNode | null = null;
let filterNode: BiquadFilterNode | null = null;
export let isAudioEnabled = false;

export const initAudio = () => {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return;
  }
  try {
    audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    
    osc = audioCtx.createOscillator();
    lfo = audioCtx.createOscillator();
    gainNode = audioCtx.createGain();
    filterNode = audioCtx.createBiquadFilter();

    osc.connect(filterNode);
    filterNode.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    // LFO controls filter frequency for breathing
    const lfoGain = audioCtx.createGain();
    lfoGain.gain.value = 800; // Sweep range
    
    lfo.connect(lfoGain);
    lfoGain.connect(filterNode.frequency);
    
    osc.start();
    lfo.start();
    
    gainNode.gain.value = 0; // start muted
    filterNode.frequency.value = 300; // Base filter frequency

    isAudioEnabled = true;
  } catch (e) {
    console.error("Audio init failed", e);
  }
};

export const updateAudioForMaterial = (material: string, speed: number) => {
  if (!audioCtx || !osc || !filterNode || !lfo || !gainNode) return;
  
  if (audioCtx.state === 'suspended') {
     audioCtx.resume();
  }

  // base properties
  let freq = 100;
  let type: OscillatorType = 'sine';
  let filterQ = 1;

  switch (material) {
    case 'MatteMetal':
      type = 'triangle';
      freq = 70;
      filterQ = 8;
      break;
    case 'PolishedGlass':
      type = 'sine';
      freq = 320;
      filterQ = 2;
      break;
    case 'OrganicLiquid':
      type = 'sine';
      freq = 110;
      filterQ = 0.5;
      break;
    case 'CosmicPlasma':
      type = 'sawtooth';
      freq = 140;
      filterQ = 15;
      break;
    case 'AncientStone':
      type = 'square';
      freq = 55;
      filterQ = 1;
      break;
    case 'TextileFabric':
      type = 'triangle';
      freq = 180;
      filterQ = 0.2;
      break;
  }

  osc.type = type;
  // glide frequency
  osc.frequency.setTargetAtTime(freq, audioCtx.currentTime, 0.5);
  filterNode.Q.setTargetAtTime(filterQ, audioCtx.currentTime, 0.5);
  
  // Set LFO speed (Hz = 1 / seconds)
  lfo.frequency.setTargetAtTime(1 / speed, audioCtx.currentTime, 0.5);
  
  // Fade in
  gainNode.gain.setTargetAtTime(0.08, audioCtx.currentTime, 1);
};

export const muteAudio = () => {
   if (!audioCtx || !gainNode) return;
   gainNode.gain.setTargetAtTime(0, audioCtx.currentTime, 0.5);
};

export const triggerHapticInteraction = (material: string) => {
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    switch (material) {
      case 'MatteMetal':
        navigator.vibrate([10, 50, 10]); // Sharp clicks
        break;
      case 'PolishedGlass':
        navigator.vibrate([60, 40, 60]); // Long soft pulses
        break;
      case 'OrganicLiquid':
        navigator.vibrate([20, 10, 40, 20, 15, 30, 20]); // Uneven rhythmic
        break;
      case 'CosmicPlasma':
        navigator.vibrate([10, 50, 10, 50]);
        break;
      case 'AncientStone':
        navigator.vibrate([40, 30, 40]);
        break;
      case 'TextileFabric':
        navigator.vibrate([15, 15, 15]);
        break;
      default:
        navigator.vibrate(10);
    }
  }
};
