import type { RealtimeResponse, RealtimeServerEvent } from "openai/resources/realtime/realtime";
import type { DirectorProgress } from "./browser-director.js";

const responseReasons = {
  turn_detected: "the server detected a new turn",
  client_cancelled: "the client cancelled the response",
  max_output_tokens: "the output token limit was reached",
  content_filter: "the response was filtered",
} as const;

export function describeResponseEnd({ status, status_details }: RealtimeResponse): string {
  const reason = status_details?.reason;
  const detail = reason ? `${responseReasons[reason] ?? reason} (${reason})` : status_details?.error?.message;
  return detail ? `${status ?? "unknown"} — ${detail}` : (status ?? "unknown");
}

export function createTokenCounter() {
  const seen = new Set<string>();
  let input = 0;
  let output = 0;
  return ({ id, usage }: RealtimeResponse, eventId: string) => {
    const key = id ?? eventId;
    if (usage && !seen.has(key)) {
      seen.add(key);
      input += usage.input_tokens ?? 0;
      output += usage.output_tokens ?? 0;
    }
    return { input, output };
  };
}

type MeterInput = "mic" | "ai";
type Meter = {
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  samples: Float32Array<ArrayBuffer>;
};

function createLevelMeters(meters: Record<MeterInput, HTMLMeterElement>) {
  const inputs: Partial<Record<MeterInput, Meter>> = {};
  let context: AudioContext | undefined;
  let frame: number | undefined;

  function sample() {
    for (const input of ["mic", "ai"] as const) {
      const meter = inputs[input];
      if (!meter) continue;
      meter.analyser.getFloatTimeDomainData(meter.samples);
      let sumSquares = 0;
      for (const value of meter.samples) sumSquares += value * value;
      meters[input].value = Math.min(1, Math.sqrt(sumSquares / meter.samples.length) * 4);
    }
    frame = requestAnimationFrame(sample);
  }

  function stop() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    for (const input of ["mic", "ai"] as const) {
      inputs[input]?.source.disconnect();
      inputs[input]?.analyser.disconnect();
      delete inputs[input];
      meters[input].value = 0;
    }
    const previous = context;
    context = undefined;
    if (previous) void previous.close().catch(() => {});
  }

  function start() {
    stop();
    try {
      context = new AudioContext();
      void context.resume().catch(() => {});
    } catch {
      // Diagnostics should never block the call if Web Audio is unavailable.
    }
  }

  function setSource(input: MeterInput, stream: MediaStream) {
    if (!context || stream.getAudioTracks().length === 0) return;
    const previous = inputs[input];
    previous?.source.disconnect();
    previous?.analyser.disconnect();
    delete inputs[input];
    try {
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser); // The audio element remains the only playback path.
      inputs[input] = { source, analyser, samples: new Float32Array(analyser.fftSize) };
      if (frame === undefined) frame = requestAnimationFrame(sample);
    } catch {
      meters[input].value = 0;
    }
  }

  return { start, stop, setSource };
}

type Light = "elder" | "ai" | "cutoff";

export function createCallDiagnostics() {
  const meter = createLevelMeters({
    mic: document.querySelector<HTMLMeterElement>("#mic-level")!,
    ai: document.querySelector<HTMLMeterElement>("#ai-level")!,
  });
  const events = document.querySelector("#realtime-events")!;
  const lastResponse = document.querySelector("#last-response")!;
  const endReason = document.querySelector("#end-reason")!;
  const memoryState = document.querySelector("#memory-state")!;
  const replyPace = document.querySelector("#reply-pace")!;
  const replyTiming = document.querySelector("#reply-timing")!;
  const lastError = document.querySelector("#last-error")!;
  const nextTopic = document.querySelector("#next-topic")!;
  const covered = document.querySelector("#covered-topics")!;
  const decision = document.querySelector("#director-decision")!;
  const directorState = document.querySelector("#director-state")!;
  const inputTokens = document.querySelector("#input-tokens")!;
  const outputTokens = document.querySelector("#output-tokens")!;
  let countTokens = createTokenCounter();
  const clock = new Intl.DateTimeFormat(undefined, {
    hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3, hour12: false,
  });
  let running = false;
  let pendingTiming: { itemId: string; stoppedAt: number; requestedAt?: number } | undefined;
  let playingResponse: string | undefined;
  let flashTimer: ReturnType<typeof setTimeout> | undefined;

  const lights = (["elder", "ai", "cutoff"] as const).map((name) => ({
    name,
    dot: document.querySelector<HTMLElement>(`#${name}-light`)!,
    state: document.querySelector(`#${name}-state`)!,
    time: document.querySelector<HTMLTimeElement>(`#${name}-change`)!,
  }));

  function setLight(name: Light, on: boolean, at: Date, refresh = false) {
    const light = lights.find((entry) => entry.name === name)!;
    if (!refresh && light.dot.dataset.active === String(on)) return;
    light.dot.dataset.active = String(on);
    light.state.textContent = on ? "On" : "Off";
    light.time.textContent = clock.format(at);
    light.time.dateTime = at.toISOString();
  }

  function flashCutoff(at: Date) {
    if (!running) return;
    setLight("cutoff", true, at, true);
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => setLight("cutoff", false, new Date()), 1000);
  }

  function start() {
    running = true;
    playingResponse = undefined;
    clearTimeout(flashTimer);
    for (const { dot, state, time } of lights) {
      dot.dataset.active = "false";
      state.textContent = "Off";
      time.textContent = "—";
      time.removeAttribute("datetime");
    }
    events.replaceChildren();
    lastResponse.textContent = "No response yet.";
    endReason.textContent = "—";
    memoryState.textContent = "off";
    replyPace.textContent = "Standard";
    replyTiming.textContent = "—";
    pendingTiming = undefined;
    lastError.textContent = "None.";
    nextTopic.textContent = "—";
    covered.textContent = "None";
    decision.textContent = "—";
    directorState.textContent = "—";
    inputTokens.textContent = "0";
    outputTokens.textContent = "0";
    countTokens = createTokenCounter();
    meter.start();
  }

  function stop() {
    if (!running) return;
    running = false;
    playingResponse = undefined;
    clearTimeout(flashTimer);
    const now = new Date();
    for (const { name } of lights) setLight(name, false, now);
    meter.stop();
  }

  function observe(event: RealtimeServerEvent) {
    const now = new Date();
    const row = document.createElement("li");
    const time = document.createElement("time");
    time.dateTime = now.toISOString();
    time.textContent = clock.format(now);
    row.append(time, ` ${event.type}`);
    events.prepend(row);
    while (events.childElementCount > 30) events.lastElementChild?.remove();

    switch (event.type) {
      case "input_audio_buffer.speech_started":
        if (running) setLight("elder", true, now);
        pendingTiming = undefined;
        break;
      case "input_audio_buffer.speech_stopped":
        if (running) {
          setLight("elder", false, now);
          pendingTiming = { itemId: event.item_id, stoppedAt: performance.now() };
        }
        break;
      case "output_audio_buffer.started":
        if (running) {
          playingResponse = event.response_id;
          setLight("ai", true, now);
          if (pendingTiming?.requestedAt !== undefined) {
            const { stoppedAt, requestedAt } = pendingTiming;
            const audioAt = performance.now();
            replyTiming.textContent = `${Math.round(audioAt - stoppedAt)} ms total (${Math.round(requestedAt - stoppedAt)} ms before request, ${Math.round(audioAt - requestedAt)} ms from request to audio)`;
            pendingTiming = undefined;
          }
        }
        break;
      case "output_audio_buffer.cleared":
      case "output_audio_buffer.stopped":
        if (running && event.response_id === playingResponse) {
          playingResponse = undefined;
          setLight("ai", false, now);
        }
        if (event.type === "output_audio_buffer.cleared") flashCutoff(now);
        break;
      case "response.done": {
        lastResponse.textContent = describeResponseEnd(event.response);
        const { input, output } = countTokens(event.response, event.event_id);
        inputTokens.textContent = input.toLocaleString();
        outputTokens.textContent = output.toLocaleString();
        if (event.response.status === "cancelled" || event.response.status === "incomplete") flashCutoff(now);
        break;
      }
      case "error":
        lastError.textContent = event.error.message;
        break;
    }
  }

  function showDirector(progress: DirectorProgress, lastDecision?: string) {
    directorState.textContent = progress.closing ? "Closing" : "Check-in";
    nextTopic.textContent = progress.next ?? "All topics covered";
    covered.textContent = progress.covered.join(", ") || "None";
    if (lastDecision) decision.textContent = lastDecision;
  }

  function showEndReason(reason: string) {
    endReason.textContent = reason;
  }

  function showMemory(enabled: boolean) {
    memoryState.textContent = enabled ? "on" : "off";
  }

  function showReplyPace(fast: boolean) {
    replyPace.textContent = fast ? "Fast" : "Standard";
  }

  function noteReplyRequested() {
    if (pendingTiming) pendingTiming.requestedAt ??= performance.now();
  }

  function ignoreTurnTiming(itemId: string) {
    if (pendingTiming?.itemId === itemId) pendingTiming = undefined;
  }

  return { start, stop, observe, showDirector, showEndReason, showMemory, showReplyPace, noteReplyRequested, ignoreTurnTiming, setSource: meter.setSource };
}
