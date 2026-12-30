import {
  Call,
  CallingState,
  SfuModels,
  StreamVideoClient,
} from "@stream-io/video-react-sdk";

/**
 * Connects Grok's realtime voice API to a Stream call.
 *
 * Stream's own `connectOpenAi` proxies to OpenAI only, so this adapter joins the
 * call as the agent's user, sends the microphone to Grok and publishes Grok's
 * voice as that participant's audio track. The agent therefore shows up in the
 * call, the recording and the transcript like any other participant.
 */

const SAMPLE_RATE = 24000;
const CHUNK_SIZE = SAMPLE_RATE / 20; // 50 ms
const CONNECT_TIMEOUT_MS = 10_000;

export interface AgentSession {
  realtimeUrl: string;
  clientSecret: string;
  instructions: string;
  agent: { id: string; name: string; token: string };
}

interface Options {
  /** The user's own call, used as the microphone source. */
  call: Call;
  session: AgentSession;
  apiKey: string;
  audioContext: AudioContext;
  onDisconnect: () => void;
}

interface RealtimeEvent {
  type: string;
  delta?: string;
  response_id?: string;
  response?: { id?: string };
  error?: { message?: string };
}

export interface RealtimeAgent {
  stop: () => Promise<void>;
}

export const encodeBase64 = (buffer: ArrayBuffer) => {
  let binary = "";
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary);
};

export const decodePcm16 = (base64: string) => {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const samples = new Float32Array(Math.floor(bytes.length / 2));
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return samples;
};

const openSocket = (url: string, clientSecret: string) =>
  new Promise<WebSocket>((resolve, reject) => {
    // Browsers cannot set headers on a WebSocket, so xAI takes the token as a subprotocol.
    const socket = new WebSocket(url, [`xai-client-secret.${clientSecret}`]);
    const fail = () => {
      clearTimeout(timeout);
      socket.close();
      reject(new Error("Could not connect to the Grok realtime API"));
    };
    const timeout = setTimeout(fail, CONNECT_TIMEOUT_MS);
    socket.onerror = fail;
    socket.onclose = fail;
    socket.onopen = () => {
      clearTimeout(timeout);
      socket.onerror = null;
      socket.onclose = null;
      resolve(socket);
    };
  });

export const startRealtimeAgent = async ({
  call,
  session,
  apiKey,
  audioContext,
  onDisconnect,
}: Options): Promise<RealtimeAgent> => {
  const cleanups: (() => unknown)[] = [];
  let stopped = false;

  const stop = async () => {
    if (stopped) return;
    stopped = true;
    for (const cleanup of cleanups.reverse()) {
      try {
        await cleanup();
      } catch (error) {
        console.warn("[agent] cleanup failed", error);
      }
    }
  };

  try {
    await audioContext.audioWorklet.addModule("/pcm-capture-worklet.js");

    // 1. Join the call as the agent and publish the track Grok will speak through.
    const client = new StreamVideoClient({
      apiKey,
      user: { id: session.agent.id, name: session.agent.name },
      token: session.agent.token,
    });
    cleanups.push(() => client.disconnectUser());

    const agentCall = client.call(call.type, call.id);
    await agentCall.camera.disable();
    await agentCall.microphone.disable();
    await agentCall.microphone.disableSpeakingWhileMutedNotification();
    cleanups.push(async () => {
      if (agentCall.state.callingState !== CallingState.LEFT) await agentCall.leave();
    });
    await agentCall.join();

    const speaker = audioContext.createMediaStreamDestination();
    await agentCall.publish(speaker.stream, SfuModels.TrackType.AUDIO);

    // 2. Connect to Grok. Billing starts here, so it happens last.
    const socket = await openSocket(session.realtimeUrl, session.clientSecret);
    cleanups.push(() => {
      socket.onclose = null;
      socket.close();
    });
    const send = (event: object) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(event));
    };

    // 3. Play Grok's audio into the agent's track.
    const playing = new Set<AudioBufferSourceNode>();
    let playhead = 0;
    let activeResponse: string | undefined;
    let interruptedResponse: string | undefined;

    const play = (samples: Float32Array<ArrayBuffer>) => {
      if (samples.length === 0) return;
      const buffer = audioContext.createBuffer(1, samples.length, SAMPLE_RATE);
      buffer.copyToChannel(samples, 0);
      const source = audioContext.createBufferSource();
      source.buffer = buffer;
      source.connect(speaker);
      source.onended = () => playing.delete(source);
      playhead = Math.max(playhead, audioContext.currentTime);
      source.start(playhead);
      playhead += buffer.duration;
      playing.add(source);
    };

    const interrupt = () => {
      interruptedResponse = activeResponse;
      playing.forEach((source) => source.stop());
      playing.clear();
      playhead = 0;
    };
    cleanups.push(interrupt);

    let ready = false;
    socket.onmessage = ({ data }) => {
      const event = JSON.parse(data) as RealtimeEvent;
      switch (event.type) {
        case "session.updated":
          ready = true;
          break;
        case "response.created":
          activeResponse = event.response?.id;
          break;
        case "response.output_audio.delta":
        case "response.audio.delta":
          // Audio still in flight for a response the user has talked over is dropped.
          if (event.delta && !(event.response_id && event.response_id === interruptedResponse)) {
            play(decodePcm16(event.delta));
          }
          break;
        case "input_audio_buffer.speech_started":
          interrupt();
          break;
        case "error":
          console.error("[agent] Grok error:", event.error?.message);
          break;
      }
    };
    socket.onclose = () => {
      void stop();
      onDisconnect();
    };

    const format = { type: "audio/pcm", rate: SAMPLE_RATE };
    send({
      type: "session.update",
      session: {
        instructions: session.instructions,
        turn_detection: { type: "server_vad" },
        audio: { input: { format }, output: { format } },
      },
    });

    // 4. Forward the user's microphone, following mute and device changes.
    const capture = new AudioWorkletNode(audioContext, "pcm-capture", {
      processorOptions: { targetSampleRate: SAMPLE_RATE, chunkSize: CHUNK_SIZE },
    });
    capture.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
      if (ready) send({ type: "input_audio_buffer.append", audio: encodeBase64(data) });
    };
    // The node outputs silence; being connected is what keeps it running.
    capture.connect(audioContext.destination);
    cleanups.push(() => {
      capture.port.onmessage = null;
      capture.disconnect();
    });

    let microphone: MediaStreamAudioSourceNode | undefined;
    const subscription = call.microphone.state.mediaStream$.subscribe((stream) => {
      microphone?.disconnect();
      microphone = stream?.getAudioTracks().length
        ? audioContext.createMediaStreamSource(stream)
        : undefined;
      microphone?.connect(capture);
    });
    cleanups.push(() => {
      subscription.unsubscribe();
      microphone?.disconnect();
    });

    return { stop };
  } catch (error) {
    await stop();
    throw error;
  }
};
