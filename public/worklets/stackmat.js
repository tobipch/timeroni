// Audio thread part of the Stackmat connection (lib/platform/stackmat.ts): hands the samples of the first
// channel to the page in blocks. A file of its own because the CSP allows no blob: scripts.
const N_BLOCK = 1024;

class StackmatInput extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(N_BLOCK);
    this.nFilled = 0;
  }

  process(inputs) {
    const channel = inputs[0][0];
    if (!channel) return true;
    // N_BLOCK is a multiple of the render quantum (128 samples).
    this.block.set(channel, this.nFilled);
    this.nFilled += channel.length;
    if (this.nFilled >= N_BLOCK) {
      this.port.postMessage(this.block, [this.block.buffer]);
      this.block = new Float32Array(N_BLOCK);
      this.nFilled = 0;
    }
    return true;
  }
}

registerProcessor("stackmat-input", StackmatInput);
