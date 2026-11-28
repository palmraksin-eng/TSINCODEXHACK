import type { RealtimeClientEvent, RealtimeServerEvent, RealtimeConversationItemFunctionCall } from "openai/resources/realtime/realtime";
import type { TranscriptTurn } from "@care/shared";
import {
  canEnd,
  closingInstruction,
  confirmedDetail,
  coverTopic,
  createDirectorState,
  hasAskedTopic,
  hasSpeechWords,
  nextInstruction,
  nextTopic,
  recordUnclearAnswer,
  silenceInstruction,
  SILENCE_INTERVAL_MS,
  topicExchange,
  type CallEndReason,
} from "./director.js";
import { OPENING_GREETING } from "./instructions.js";

type DirectorSession = { expectedMedications: string[]; instructions: string };
type ElderTurn = {
  order?: number;
  deadline?: number;
  audioStartMs?: number;
  durationMs?: number;
  transcript?: string;
  resolved?: boolean;
};
export type DirectorProgress = { next?: string; covered: string[]; closing: boolean };

const TRANSCRIPT_WAIT_MS = 1200;
const RESPONSE_ACK_WAIT_MS = 2500;
const UNCLEAR_AUDIO_WAIT_MS = 5000;
const RECOVER_UNCLEAR_AUDIO = "Listen to her latest audio. If she said words, reply to them briefly and continue the check-in. If it was only a cough or background noise, gently repeat your last question in a few words.";

export function attachDirector(
  channel: RTCDataChannel,
  session: DirectorSession,
  endCall: (reason: CallEndReason) => void,
  log: (decision: string, detail?: unknown) => void,
  getTranscript: () => readonly TranscriptTurn[],
) {
  const initialState = createDirectorState(session.expectedMedications);
  let state = initialState;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closingTimeout: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let lastActivityAt: number | undefined;
  let unclearAudioDeadline: number | undefined;
  let speakingItem: string | undefined;
  let requestedUntil: number | undefined;
  let generating: string | undefined;
  let greetingResponse: string | undefined;
  let playing: string | undefined;
  let closing: "declined" | "emergency" | undefined;
  let recap: { attempt: "1" | "2"; responseId?: string; audioStarted?: boolean } | undefined;
  let queuedReply: string | undefined;
  let lastRejectedTopic: string | undefined;
  let started = false;
  let lastElderItem: string | undefined;
  let turnOrder = 0;

  const elderTurns = new Map<string, ElderTurn>();
  const cleared = new Set<string>();
  const answeredTools = new Set<string>();
  const reportedFacts = new Map<string, unknown>();

  function send(event: RealtimeClientEvent) {
    if (!stopped && channel.readyState === "open") channel.send(JSON.stringify(event));
  }

  function start() {
    if (stopped || started || channel.readyState !== "open") return;
    const now = performance.now();
    started = true;
    lastActivityAt = now;
    requestedUntil = now + RESPONSE_ACK_WAIT_MS;
    send({
      type: "response.create",
      response: {
        instructions: `Speak this exact Thai greeting word for word, including ค่ะ and คะ. Say it once and wait. Do not add any other words.\n"${OPENING_GREETING}"`,
        metadata: { director_greeting: "1" },
        tool_choice: "none",
      },
    });
    log("opening greeting requested");
    plan();
  }

  function respond(instruction: string, rebound = false) {
    requestedUntil = performance.now() + RESPONSE_ACK_WAIT_MS;
    send({
      type: "response.create",
      response: {
        instructions: `${session.instructions}\nFor this response: ${instruction}`,
        ...(rebound ? { metadata: { director_rebound: "1" } } : {}),
      },
    });
    log("reply sent", { silenceGuard: rebound });
  }

  function replyToTool(callId: string, output: string) {
    answeredTools.add(callId);
    send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callId, output } });
  }

  function finish(reason: CallEndReason) {
    stop();
    endCall(reason);
  }

  function startRecap() {
    requestRecap("1");
  }

  function requestRecap(attempt: "1" | "2") {
    recap = { attempt };
    queuedReply = undefined;
    const transcript = getTranscript();
    const confirmed = new Map<string, string>();
    for (const [topic, detail] of reportedFacts) {
      const exchange = topicExchange(topic, transcript);
      const fact = exchange && confirmedDetail(topic, exchange, detail, session.expectedMedications);
      if (fact) confirmed.set(topic, fact);
    }
    send({
      type: "response.create",
      response: {
        instructions: `${session.instructions}\nFor this response: ${closingInstruction({ ...state, confirmed }, attempt === "2")}`,
        metadata: { director_closing: attempt },
        tool_choice: "none",
      },
    });
    closingTimeout = setTimeout(recoverRecap, 4000);
    log(attempt === "1" ? "closing recap requested" : "closing recap retried");
  }

  function recoverRecap() {
    if (!recap) return;
    clearTimeout(closingTimeout);
    if (recap.attempt === "2") {
      finish("recap timeout");
      return;
    }
    // Free a stalled generation slot before requesting the retry. Audio that
    // has started clears this timeout, so the retry never interrupts playback.
    if (recap.responseId && generating === recap.responseId) {
      send({ type: "response.cancel", response_id: recap.responseId });
    }
    requestRecap("2");
  }

  function queueReply(instruction: string, fromElder = false) {
    if (!fromElder && queuedReply) return;
    queuedReply = instruction;
    if (playing || generating || requestedUntil !== undefined || speakingItem) log("reply queued");
  }

  function resolveTurn(itemId: string, turn: ElderTurn) {
    turn.resolved = true;
    turn.deadline = undefined;
    const previousOrder = lastElderItem ? elderTurns.get(lastElderItem)?.order ?? 0 : 0;
    if ((turn.order ?? 0) < previousOrder) return;
    const now = performance.now();
    const unclear = !hasSpeechWords(turn.transcript ?? "");
    if (unclear) {
      unclearAudioDeadline ??= now + UNCLEAR_AUDIO_WAIT_MS;
      if (turn.transcript === "" && turn.durationMs !== undefined && turn.durationMs >= 0 && turn.durationMs < 300) {
        send({ type: "conversation.item.delete", item_id: itemId });
        log("ignored noise", itemId);
        return;
      }
      log("noise or unclear audio, asked to recover", itemId);
    }
    lastElderItem = itemId;
    lastActivityAt = now;
    const instruction = turn.transcript === undefined
      ? `The elder's transcript is late. ${RECOVER_UNCLEAR_AUDIO}`
      : unclear ? RECOVER_UNCLEAR_AUDIO
        : "Respond briefly to what the elder just said. Confirm key facts as needed and continue the check-in.";
    queueReply(instruction, true);
  }

  function elderText(): string {
    const transcript = lastElderItem ? elderTurns.get(lastElderItem)?.transcript : undefined;
    return transcript && hasSpeechWords(transcript) ? transcript.trim() : "";
  }

  function decideEnding(callId: string, reason: unknown) {
    const allowed = canEnd(state, reason, elderText());
    if (allowed && (reason === "declined" || reason === "emergency")) closing = reason;
    log(allowed ? "ending allowed" : "ending denied", reason);
    if (allowed) {
      replyToTool(callId, reason === "completed" ? "The app will handle the closing recap." : "Ending accepted.");
    } else {
      const instruction = `Not finished. ${nextInstruction(state)}`;
      replyToTool(callId, instruction);
      queueReply(instruction);
    }
  }

  function handleTopic(callId: string, topicId: unknown, outcome: unknown, detail: unknown) {
    const topic = state.remaining.find(({ id }) => id === topicId);
    if (!topic) {
      replyToTool(callId, "No change. That topic is already covered or invalid.");
      return;
    }

    const transcript = getTranscript();
    const asked = hasAskedTopic(topic.id, transcript);
    if (!asked && lastRejectedTopic !== topic.id) {
      lastRejectedTopic = topic.id;
      const instruction = `Ask now: "${topic.hint}"`;
      replyToTool(callId, instruction);
      queueReply(instruction);
      log("topic rejected", { topic: topic.id });
      return;
    }
    lastRejectedTopic = undefined;

    let instruction: string;
    if (!asked) {
      // Stop the loop on a repeated tool call. Without a question, there is no fact to recap.
      state = coverTopic(state, topic.id);
      instruction = `Moving on without a confirmed fact. ${nextInstruction(state)}`;
    } else if (outcome === "unclear") {
      const exchange = topicExchange(topic.id, transcript);
      const { state: updated, result } = recordUnclearAnswer(state, topic.id, lastElderItem ?? exchange?.answer.itemId);
      state = updated;
      if (result === "unchanged") {
        replyToTool(callId, "No change. Wait for a new answer before reporting another unclear turn.");
        return;
      }
      instruction = result === "retry"
        ? `One answer was unclear. Ask it once more in simpler words (${topic.hint}).`
        : `The answer is still unclear after two tries. Acknowledge it briefly and move on. ${nextInstruction(state)}`;
    } else {
      reportedFacts.set(topic.id, detail);
      state = coverTopic(state, topic.id);
      instruction = `Topic covered. ${nextInstruction(state)}`;
    }
    replyToTool(callId, instruction);
    queueReply(instruction);
    log("topic result", { topic: topic.id, outcome });
  }

  function handleTool(item: RealtimeConversationItemFunctionCall) {
    const callId = item.call_id;
    if (!callId || answeredTools.has(callId)) return;
    let args: { topic?: unknown; reason?: unknown; outcome?: unknown; detail?: unknown } | null = null;
    try {
      args = JSON.parse(item.arguments);
    } catch {
      // Missing or malformed arguments still go through the topic and ending guards.
    }
    if (item.name === "topic_done") {
      handleTopic(callId, args?.topic, args?.outcome, args?.detail);
    } else if (item.name === "end_check_in") {
      decideEnding(callId, args?.reason);
    }
  }

  function plan() {
    clearTimeout(timer);
    if (stopped || recap || channel.readyState !== "open") return;

    const now = performance.now();
    let nextAt = Infinity;
    for (const [itemId, turn] of elderTurns) {
      if (turn.deadline === undefined) continue;
      if (turn.deadline <= now) resolveTurn(itemId, turn);
      else nextAt = Math.min(nextAt, turn.deadline);
    }
    const awaitingTranscript = nextAt !== Infinity;

    if (requestedUntil !== undefined && requestedUntil <= now) requestedUntil = undefined;
    if (requestedUntil !== undefined) nextAt = Math.min(nextAt, requestedUntil);
    if (unclearAudioDeadline !== undefined && !playing && !speakingItem && !closing && !canEnd(state, "completed", "")) {
      if (now >= unclearAudioDeadline) {
        unclearAudioDeadline = undefined;
        queuedReply = undefined;
        // Free a stalled generation slot without interrupting audio that is already playing.
        if (generating) send({ type: "response.cancel", response_id: generating });
        generating = undefined;
        lastActivityAt = now;
        respond(silenceInstruction(state), true);
        log("unclear audio recovery line");
        nextAt = Math.min(nextAt, requestedUntil ?? Infinity);
      } else {
        nextAt = Math.min(nextAt, unclearAudioDeadline);
      }
    }
    if (!playing && !generating && requestedUntil === undefined) {
      if (closing) {
        finish(closing);
        return;
      }
      if (!speakingItem) {
        if (canEnd(state, "completed", "")) {
          if (nextAt === Infinity) startRecap();
          else timer = setTimeout(plan, Math.max(0, nextAt - now));
          return;
        }
        if (queuedReply && !awaitingTranscript) {
          const instruction = queuedReply;
          queuedReply = undefined;
          respond(instruction);
          nextAt = Math.min(nextAt, requestedUntil ?? Infinity);
        } else if (lastActivityAt !== undefined) {
          const silenceAt = lastActivityAt + SILENCE_INTERVAL_MS;
          // Give pending transcripts at most one additional transcription window.
          const guardAt = awaitingTranscript ? silenceAt + TRANSCRIPT_WAIT_MS : silenceAt;
          if (!queuedReply && now >= guardAt) {
            lastActivityAt = now;
            state = { ...state, rebounds: state.rebounds + 1 };
            respond(silenceInstruction(state), true);
            log("silence guard", { count: state.rebounds });
            nextAt = Math.min(nextAt, requestedUntil ?? Infinity);
          } else if (!queuedReply) {
            nextAt = Math.min(nextAt, guardAt);
          }
        }
      }
    }
    if (nextAt !== Infinity) timer = setTimeout(plan, Math.max(0, nextAt - now));
  }

  function observe(event: RealtimeServerEvent) {
    if (stopped) return;
    if (recap && (event.type === "input_audio_buffer.speech_started" ||
        event.type === "input_audio_buffer.speech_stopped" ||
        event.type === "conversation.item.input_audio_transcription.completed")) return;
    switch (event.type) {
      case "input_audio_buffer.speech_started": {
        speakingItem = event.item_id;
        const turn = elderTurns.get(event.item_id) ?? {};
        turn.audioStartMs = event.audio_start_ms;
        elderTurns.set(event.item_id, turn);
        break;
      }
      case "input_audio_buffer.speech_stopped": {
        if (speakingItem === event.item_id) speakingItem = undefined;
        const turn = elderTurns.get(event.item_id) ?? {};
        if (turn.order !== undefined) break;
        if (turn.audioStartMs !== undefined) turn.durationMs = event.audio_end_ms - turn.audioStartMs;
        turn.order = ++turnOrder;
        elderTurns.set(event.item_id, turn);
        if (turn.transcript === undefined) turn.deadline = performance.now() + TRANSCRIPT_WAIT_MS;
        else resolveTurn(event.item_id, turn);
        break;
      }
      case "conversation.item.input_audio_transcription.completed": {
        const turn = elderTurns.get(event.item_id) ?? {};
        if (turn.transcript !== undefined) break;
        turn.transcript = event.transcript.trim();
        elderTurns.set(event.item_id, turn);
        if (!turn.resolved && turn.order !== undefined) resolveTurn(event.item_id, turn);
        break;
      }
      case "response.created":
        requestedUntil = undefined;
        generating = event.response.id;
        if (event.response.metadata?.director_greeting) greetingResponse = event.response.id;
        if (recap && event.response.metadata?.director_closing === recap.attempt) recap.responseId = event.response.id;
        break;
      case "response.done": {
        const { id, status, output, metadata } = event.response;
        if (id === generating) generating = undefined;
        if (recap) {
          if (id && metadata?.director_closing === recap.attempt) recap.responseId = id;
          break;
        }
        if (status !== "completed" || !id || cleared.has(id)) break;
        if (!metadata?.director_rebound && state.rebounds > 0) {
          state = { ...state, rebounds: 0 };
          log("normal reply reset rebounds");
        }
        for (const item of output ?? []) {
          if (item.type === "function_call") handleTool(item);
        }
        break;
      }
      case "output_audio_buffer.started":
        playing = event.response_id;
        unclearAudioDeadline = undefined;
        if (recap?.responseId === event.response_id) {
          recap.audioStarted = true;
          clearTimeout(closingTimeout);
        }
        break;
      case "output_audio_buffer.stopped":
        if (playing === event.response_id) playing = undefined;
        lastActivityAt = performance.now();
        if (unclearAudioDeadline !== undefined) unclearAudioDeadline = lastActivityAt + UNCLEAR_AUDIO_WAIT_MS;
        if (recap?.responseId === event.response_id && recap.audioStarted && !cleared.has(event.response_id)) {
          finish("recap finished");
          return;
        }
        if (event.response_id === greetingResponse && !cleared.has(event.response_id)) {
          log("opening greeting played");
        }
        break;
      case "output_audio_buffer.cleared":
        // Incoming noise never clears or cancels playing audio.
        cleared.add(event.response_id);
        if (playing === event.response_id) playing = undefined;
        if (recap?.responseId === event.response_id) recoverRecap();
        break;
      default:
        return;
    }
    plan();
  }

  function stop() {
    stopped = true;
    clearTimeout(timer);
    clearTimeout(closingTimeout);
  }

  function progress(): DirectorProgress {
    return {
      next: nextTopic(state)?.id,
      covered: initialState.remaining.filter(({ id }) => !state.remaining.some((topic) => topic.id === id))
        .map(({ id }) => id),
      closing: closing !== undefined || recap !== undefined,
    };
  }

  return { start, observe, stop, progress };
}
