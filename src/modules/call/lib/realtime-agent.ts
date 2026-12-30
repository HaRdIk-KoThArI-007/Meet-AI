import {
  Call,
  CallingState,
  SfuModels,
  StreamVideoClient,
} from "@stream-io/video-react-sdk";

/**
 * Connects the Gemini Live API to a Stream call.
 *
 * Stream's own `connectOpenAi` proxies to OpenAI only, so this adapter joins the
 * call as the agent's user, sends the microphone to Gemini and publishes Gemini's
 * voice as that participant's audio track. The agent therefore shows up in the
 * call, the recording and the transcript like any other participant.
 */

const INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;
const CHUNK_SIZE = INPUT_SAMPLE_RATE / 20; // 50 ms
const CONNECT_TIMEOUT_MS = 10_000;

export interface AgentSession {
  liveUrl: string;
  liveToken: string;
  model: string;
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

interface LiveMessage {
  setupComplete?: object;
  serverContent?: {
    interrupted?: boolean;
    modelTurn?: { parts?: { inlineData?: { data?: string } }[] };
  };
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

// Gemini sends its JSON messages as binary frames.
const parseMessage = (data: string | ArrayBuffer) =>
  JSON.parse(typeof data === "string" ? data : new TextDecoder().decode(data)) as LiveMessage;

const openSocket = ({ liveUrl, liveToken, model }: AgentSession) =>
  new Promise<WebSocket>((resolve, reject) => {
    // Browsers cannot set headers on a WebSocket, so Gemini takes the token as a parameter.
    const socket = new WebSocket(`${liveUrl}?access_token=${encodeURIComponent(liveToken)}`);
    socket.binaryType = "arraybuffer";
    const fail = () => {
      clearTimeout(timeout);
      socket.onclose = null;
      socket.close();
      reject(new Error("Could not connect to the Gemini Live API"));
    };
    const timeout = setTimeout(fail, CONNECT_TIMEOUT_MS);
    socket.onerror = fail;
    // A rejected token or an exhausted quota closes the socket after it has opened.
    socket.onclose = ({ code, reason }) => {
      console.error("[agent] Gemini closed the connection:", code, reason);
      fail();
    };
    // The real setup is locked into the token; the protocol still requires this message.
    socket.onopen = () => socket.send(JSON.stringify({ setup: { model: `models/${model}` } }));
    socket.onmessage = ({ data }) => {
      if (!parseMessage(data).setupComplete) return;
      clearTimeout(timeout);
      socket.onerror = null;
      socket.onclose = null;
      socket.onmessage = null;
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

    // 1. Join the call as the agent and publish the track Gemini will speak through.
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

    // After a dropped connection the SDK only restores its own microphone and camera
    // tracks, so without this the agent would stay silent for the rest of the call.
    let reconnecting = false;
    const callingState = agentCall.state.callingState$.subscribe((state) => {
      if (state === CallingState.JOINED && reconnecting) {
        agentCall.publish(speaker.stream, SfuModels.TrackType.AUDIO).catch((error) => {
          if (stopped) return;
          console.error("[agent] Could not restore the agent's audio", error);
          void stop();
          onDisconnect();
        });
      }
      reconnecting = state !== CallingState.JOINED;
    });
    cleanups.push(() => callingState.unsubscribe());

    // 2. Connect to Gemini last, because the session times out without audio.
    const socket = await openSocket(session);
    cleanups.push(() => {
      socket.onclose = null;
      socket.close();
    });
    const send = (event: object) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(event));
    };

    // 3. Play Gemini's audio into the agent's track.
    const playing = new Set<AudioBufferSourceNode>();
    let playhead = 0;

    const play = (samples: Float32Array<ArrayBuffer>) => {
      if (samples.length === 0) return;
      const buffer = audioContext.createBuffer(1, samples.length, OUTPUT_SAMPLE_RATE);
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
      playing.forEach((source) => source.stop());
      playing.clear();
      playhead = 0;
    };
    cleanups.push(interrupt);

    socket.onmessage = ({ data }) => {
      const content = parseMessage(data).serverContent;
      // The user has talked over the agent.
      if (content?.interrupted) interrupt();
      for (const part of content?.modelTurn?.parts ?? []) {
        if (part.inlineData?.data) play(decodePcm16(part.inlineData.data));
      }
    };
    socket.onclose = ({ code, reason }) => {
      console.warn("[agent] Gemini closed the connection:", code, reason);
      void stop();
      onDisconnect();
    };

    // 4. Forward the user's microphone, following mute and device changes.
    const capture = new AudioWorkletNode(audioContext, "pcm-capture", {
      processorOptions: { targetSampleRate: INPUT_SAMPLE_RATE, chunkSize: CHUNK_SIZE },
    });
    capture.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
      send({
        realtimeInput: {
          audio: { data: encodeBase64(data), mimeType: `audio/pcm;rate=${INPUT_SAMPLE_RATE}` },
        },
      });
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
