import type { CallExtraction, TranscriptTurn } from "@care/shared";
import type { RealtimeServerEvent } from "openai/resources/realtime/realtime";
import { attachDirector } from "./browser-director.js";
import { hasSpeechWords, type CallEndReason } from "./director.js";
import { createCallDiagnostics } from "./diagnostics.js";
import { collectTranscript, type TimedTranscriptEvent, type TranscriptEvent } from "./transcript.js";

const startButton = document.querySelector<HTMLButtonElement>("#start")!;
const hangupButton = document.querySelector<HTMLButtonElement>("#hangup")!;
const status = document.querySelector("#status")!;
const audio = document.querySelector<HTMLAudioElement>("#remote")!;
const liveTranscript = document.querySelector("#transcript")!;
const resultPanel = document.querySelector<HTMLElement>("#result")!;
const debug = new URLSearchParams(window.location.search).get("debug") === "1";
const diagnostics = createCallDiagnostics();

type Session = { value: string; callId: string; elderId: string; expectedMedications: string[]; instructions: string; memoryEnabled: boolean; quickReplies: boolean };
type PendingCall = { callId: string; elderId: string; startedAt: string; transcript: TranscriptTurn[]; endReason: CallEndReason };
type Call = {
  session: Session;
  startedAt: string;
  microphone: MediaStream;
  peer: RTCPeerConnection;
  events: TimedTranscriptEvent[];
  timeout?: ReturnType<typeof setTimeout>;
  stopDirector?: () => void;
};

let active: Call | undefined;
let pending: PendingCall | undefined;

function renderList(element: Element, lines: string[], empty = "None reported.") {
  element.replaceChildren(...(lines.length ? lines : [empty]).map((line) => {
    const row = document.createElement("li");
    row.textContent = line;
    return row;
  }));
}

function renderExtraction(extraction: CallExtraction) {
  document.querySelector("#summary")!.textContent = extraction.summary;
  renderList(document.querySelector("#medication")!, extraction.medication.map(
    ({ name, status }) => `${name}: ${status.replaceAll("_", " ")}`,
  ));
  const { score, reason } = extraction.mood;
  document.querySelector("#mood")!.textContent = `${score === null ? "Unclear" : `${score}/5`} · ${reason}`;
  renderList(document.querySelector("#issues")!, extraction.issues.map(({ description }) => description));
  renderList(document.querySelector("#appointments")!, extraction.appointments.map(
    ({ what, whenText, dateIso }) => `${what} · ${whenText}${dateIso ? ` (${dateIso})` : ""}`,
  ));
  resultPanel.hidden = false;
}

async function saveCall(call: PendingCall) {
  status.textContent = "Saving the check-in…";
  try {
    const { callId, ...body } = call;
    const response = await fetch(`/calls/${encodeURIComponent(callId)}/finish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error("Could not save the check-in.");
    const { extraction }: { extraction: CallExtraction } = await response.json();
    renderExtraction(extraction);
    pending = undefined;
    status.textContent = "Check-in saved.";
  } catch {
    status.textContent = "Could not save the check-in. Retry after checking the voice server.";
  } finally {
    startButton.textContent = pending ? "Retry saving check-in" : "Start check-in call";
    startButton.disabled = false;
  }
}

function closeCall(call: Call) {
  call.stopDirector?.();
  diagnostics.stop();
  clearTimeout(call.timeout);
  for (const track of call.microphone.getTracks()) track.stop();
  call.peer.close();
  audio.srcObject = null;
}

async function endCall(call: Call, reason: CallEndReason) {
  if (active !== call) return;
  call.stopDirector?.();
  diagnostics.stop();
  diagnostics.showEndReason(reason);
  console.info("Call ended", { callId: call.session.callId, reason });
  active = undefined;
  hangupButton.disabled = true;
  status.textContent = "Finishing the check-in…";
  for (const track of call.microphone.getTracks()) track.stop();
  if (reason !== "channel closed") await new Promise((resolve) => setTimeout(resolve, 1200));
  closeCall(call);
  pending = {
    callId: call.session.callId,
    elderId: call.session.elderId,
    startedAt: call.startedAt,
    transcript: collectTranscript(call.events),
    endReason: reason,
  };
  await saveCall(pending);
}

async function startCall() {
  startButton.disabled = true;
  if (pending) {
    await saveCall(pending);
    return;
  }
  status.textContent = "Connecting…";
  resultPanel.hidden = true;
  liveTranscript.replaceChildren();
  diagnostics.start();
  let microphone: MediaStream | undefined;
  let call: Call | undefined;
  try {
    microphone = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    diagnostics.setSource("mic", microphone);
    const options = new URLSearchParams(window.location.search);
    const sessionUrl = new URL("/browser/session", window.location.origin);
    if (options.get("fresh") === "1") sessionUrl.searchParams.set("fresh", "1");
    if (options.get("pace") === "fast") sessionUrl.searchParams.set("pace", "fast");
    const response = await fetch(sessionUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error("Could not start a Realtime session. Check the voice server configuration.");
    const session: Session = await response.json();
    diagnostics.showMemory(session.memoryEnabled);
    diagnostics.showReplyPace(session.quickReplies);
    const peer = new RTCPeerConnection();
    const current: Call = { session, peer, microphone, startedAt: new Date().toISOString(), events: [] };
    active = call = current;
    peer.ontrack = ({ streams, track }) => {
      if (active !== current || track.kind !== "audio") return;
      const stream = streams[0] ?? new MediaStream([track]);
      audio.srcObject = stream;
      diagnostics.setSource("ai", stream);
    };
    for (const track of microphone.getAudioTracks()) peer.addTrack(track, microphone);

    const channel = peer.createDataChannel("oai-events");
    const director = attachDirector(channel, session, (reason) => void endCall(current, reason), (decision, detail) => {
      diagnostics.showDirector(director.progress(), decision);
      if (decision === "reply sent") diagnostics.noteReplyRequested();
      if (decision === "ignored noise" && typeof detail === "string") diagnostics.ignoreTurnTiming(detail);
      if (debug) console.debug("Call director", decision, detail);
    }, () => collectTranscript(current.events));
    current.stopDirector = director.stop;
    diagnostics.showDirector(director.progress());
    channel.onmessage = ({ data }) => {
      const event: RealtimeServerEvent = JSON.parse(data);
      diagnostics.observe(event);
      if (debug) console.debug("Realtime event", event.type);
      if (event.type === "conversation.item.input_audio_transcription.completed" &&
          (!hasSpeechWords(event.transcript) ||
           (director.progress().closing && /^(?:ฮิฮิ|เอ่อ)[\s\p{P}]*$/u.test(event.transcript.trim())))) {
        director.observe(event);
        return;
      }
      switch (event.type) {
        case "conversation.item.added":
        case "conversation.item.created":
        case "conversation.item.input_audio_transcription.completed":
        case "response.output_audio_transcript.done":
        case "conversation.item.truncated":
        case "conversation.item.deleted":
          current.events.push({ event: event as TranscriptEvent, receivedAt: new Date().toISOString() });
          renderList(liveTranscript, collectTranscript(current.events).map(
            ({ speaker, text }) => `${speaker === "ai" ? "AI" : "Elder"}: ${text}`,
          ), "Waiting for speech…");
          break;
        case "error":
          status.textContent = event.error.message;
          console.error("Realtime error", event.error.message);
          break;
      }
      director.observe(event);
    };
    const connectionTimeout = setTimeout(() => {
      if (active !== current) return;
      closeCall(current);
      active = undefined;
      status.textContent = "The call could not connect. Try again.";
      startButton.disabled = false;
      hangupButton.disabled = true;
    }, 30000);
    current.timeout = connectionTimeout;
    channel.onopen = () => {
      if (active !== current) return;
      clearTimeout(connectionTimeout);
      hangupButton.disabled = false;
      status.textContent = "Check-in in progress.";
      current.timeout = setTimeout(() => {
        if (!director.progress().closing) void endCall(current, "4-minute limit");
      }, 4 * 60 * 1000);
      director.start();
    };
    channel.onclose = () => {
      if (active === current && !hangupButton.disabled) void endCall(current, "channel closed");
    };

    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);
    const answer = await fetch("https://api.openai.com/v1/realtime/calls", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.value}`,
        "Content-Type": "application/sdp",
      },
      body: offer.sdp,
      signal: AbortSignal.timeout(20000),
    });
    if (!answer.ok) throw new Error("OpenAI could not establish the audio connection.");
    await peer.setRemoteDescription({ type: "answer", sdp: await answer.text() });
  } catch (error) {
    if (call) {
      if (active === call) active = undefined;
      closeCall(call);
    } else {
      diagnostics.stop();
      for (const track of microphone?.getTracks() ?? []) track.stop();
    }
    hangupButton.disabled = true;
    startButton.disabled = false;
    status.textContent = error instanceof Error ? error.message : "Could not start the check-in.";
  }
}

startButton.addEventListener("click", () => void startCall());
hangupButton.addEventListener("click", () => {
  if (active) void endCall(active, "user hung up");
});
