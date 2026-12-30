// TinyASR WebAudio live capture
// Звук остаётся на устройстве: не логируется, не хранится и не отправляется.

const TARGET_RATE = 16000;
const BLOCK_SIZE = 4096;

// В Expo AudioRecorder.web поле stream есть в runtime, но в типах оно private.
function getStream(recorder: unknown): MediaStream | null {
  if (typeof recorder !== 'object' || recorder === null) return null;
  if (typeof MediaStream === 'undefined') return null;
  const stream = (recorder as { stream?: unknown }).stream;
  if (!(stream instanceof MediaStream)) return null;
  return stream.getAudioTracks().some((track) => track.readyState === 'live') ? stream : null;
}

function createContext(): AudioContext | null {
  const scope = globalThis as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Context = scope.AudioContext ?? scope.webkitAudioContext;
  return Context ? new Context() : null;
}

// Ресемплер с фильтром нижних частот. Хвост входа и точная дробная позиция
// сохраняются между блоками, поэтому на стыках нет щелчков и дрейфа.
function createResampler(sampleRate: number): (input: Float32Array) => Float32Array {
  const rate = Math.round(sampleRate);
  if (rate === TARGET_RATE) return (input) => new Float32Array(input);

  const cutoff = 0.9 * Math.min(1, TARGET_RATE / rate);
  const half = Math.ceil(12 / cutoff);
  const kernels = new Map<number, Float32Array>();

  // Число фаз конечно: 1 для 48 кГц, 160 для 44.1 кГц.
  const kernelFor = (phase: number): Float32Array => {
    const cached = kernels.get(phase);
    if (cached) return cached;
    const taps = new Float32Array(half * 2);
    let sum = 0;
    for (let i = 0; i < taps.length; i += 1) {
      const distance = i - half + 1 - phase / TARGET_RATE;
      const angle = Math.PI * cutoff * distance;
      const sinc = angle === 0 ? 1 : Math.sin(angle) / angle;
      const value = sinc * (0.5 + 0.5 * Math.cos((Math.PI * distance) / half));
      taps[i] = value;
      sum += value;
    }
    for (let i = 0; i < taps.length; i += 1) taps[i] /= sum;
    kernels.set(phase, taps);
    return taps;
  };

  let tail = new Float32Array(half - 1);
  let base = half - 1;
  let phase = 0;

  return (input) => {
    const data = new Float32Array(tail.length + input.length);
    data.set(tail);
    data.set(input, tail.length);

    const output: number[] = [];
    while (base + half < data.length) {
      const taps = kernelFor(phase);
      const start = base - half + 1;
      let value = 0;
      for (let i = 0; i < taps.length; i += 1) value += data[start + i] * taps[i];
      output.push(value);
      phase += rate;
      base += Math.floor(phase / TARGET_RATE);
      phase %= TARGET_RATE;
    }

    const consumed = Math.min(base - half + 1, data.length);
    tail = data.slice(consumed);
    base -= consumed;
    return Float32Array.from(output);
  };
}

/**
 * Отдаёт звук уже идущей записи блоками моно 16 кГц.
 * Вызывать после подготовки рекордера. Никогда не бросает; возвращает cleanup.
 */
export function captureTiny(
  recorder: unknown,
  onPcm: (samples: Float32Array) => void,
): () => void {
  let context: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let processor: ScriptProcessorNode | null = null;
  let stopped = false;

  // Треки принадлежат рекордеру, поэтому их не останавливаем.
  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    try {
      if (processor) processor.onaudioprocess = null;
      source?.disconnect();
      processor?.disconnect();
    } catch {
      // Граф уже отключён.
    }
    try {
      if (context && context.state !== 'closed') context.close().catch(() => undefined);
    } catch {
      // Контекст уже закрыт.
    }
  };

  try {
    const stream = getStream(recorder);
    if (!stream) return stop;
    context = createContext();
    if (!context) return stop;

    const resample = createResampler(context.sampleRate);
    source = context.createMediaStreamSource(stream);
    processor = context.createScriptProcessor(BLOCK_SIZE, 1, 1);
    processor.onaudioprocess = (event: AudioProcessingEvent): void => {
      if (stopped) return;
      try {
        // На выходе тишина: без эха в динамиках.
        event.outputBuffer.getChannelData(0).fill(0);
        const samples = resample(event.inputBuffer.getChannelData(0));
        if (samples.length) onPcm(samples);
      } catch {
        stop();
      }
    };
    source.connect(processor);
    // Без подключения к destination браузер не вызывает onaudioprocess.
    processor.connect(context.destination);
    if (context.state !== 'running') context.resume().catch(() => undefined);
  } catch {
    stop();
  }
  return stop;
}
