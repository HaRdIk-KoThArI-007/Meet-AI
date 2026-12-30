// Resamples microphone audio to mono PCM16 at the target rate. While the
// microphone is off it keeps emitting silence, so that the server-side voice
// detection can still notice that the user has stopped speaking.
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.ratio = sampleRate / processorOptions.targetSampleRate;
    this.chunk = new Int16Array(processorOptions.chunkSize);
    this.length = 0;
    this.position = 0;
    this.previous = 0;
  }

  push(sample) {
    const clamped = Math.max(-1, Math.min(1, sample));
    this.chunk[this.length++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    if (this.length === this.chunk.length) {
      this.port.postMessage(this.chunk.slice().buffer);
      this.length = 0;
    }
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    const frames = input ? input.length : 128;

    // position is relative to this block; -1 is the last sample of the previous one.
    while (this.position <= frames - 1) {
      const index = Math.floor(this.position);
      const fraction = this.position - index;
      const current = input ? (index < 0 ? this.previous : input[index]) : 0;
      const next = input ? input[Math.min(index + 1, frames - 1)] : 0;
      this.push(current + (next - current) * fraction);
      this.position += this.ratio;
    }

    this.position -= frames;
    this.previous = input ? input[frames - 1] : 0;
    return true;
  }
}

registerProcessor("pcm-capture", PcmCaptureProcessor);
