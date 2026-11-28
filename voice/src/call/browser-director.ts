import type { RealtimeClientEvent, RealtimeServerEvent, RealtimeConversationItemFunctionCall } from "openai/resources/realtime/realtime";
import { advanceGreeting, canEnd, closingInstruction, coverTopic, createDirectorState, MAX_REBOUNDS, nextInstruction, nextRebound, nextTopic, recordTopicAttempt, type ReboundTiming } from "./director.js";
import { OPENING_GREETING } from "./instructions.js";

type DirectorSession = { expectedMedications: string[]; instructions: string };
type PendingDecline = { callId: string; itemId: string; until: number };
export type DirectorProgress = { next?: string; covered: string[]; closing: boolean };

export function attachDirector(
  channel: RTCDataChannel,
  session: DirectorSession,
  endCall: () => void,
  log: (decision: string, detail?: unknown) => void,
) {
  const initialState = createDirectorState(session.expectedMedications);
  let state = initialState;
  let timing: ReboundTiming = {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closingTimeout: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let speaking = false;
  let generating: string | undefined;
  let greetingResponse: string | undefined;
  let greetingCompleted = false;
  let greetingReply: string | undefined;
  let mostRecentResponse: string | undefined;
  let playing: string | undefined;
  let closing = false;
  let recap: { responseId?: string } | undefined;
  let queuedInstruction: { text: string; questionOnly?: boolean } | undefined;
  let waitingForDecline: PendingDecline | undefined;
  let lastElderItem: string | undefined;
  let lastElderText = "";

  const cleared = new Set<string>();
  const questions = new Set<string>();
  const normalResponses = new Set<string>();
  const answeredTools = new Set<string>();

  function send(event: RealtimeClientEvent) {
    if (!stopped && channel.readyState === "open") channel.send(JSON.stringify(event));
  }

  function start() {
    if (stopped || state.greeting !== "pending" || channel.readyState !== "open") return;
    state = advanceGreeting(state, "start");
    send({
      type: "response.create",
      response: {
        instructions: `Speak this exact Thai greeting word for word, including ค่ะ and คะ. Say it once and wait. Do not add any other words.\n"${OPENING_GREETING}"`,
        metadata: { director_greeting: "1" },
        tool_choice: "none",
      },
    });
    log("opening greeting requested");
  }

  function respond(instruction: string, rebound = false, questionOnly = false) {
    if (rebound) log("rebound sent", instruction);
    send({
      type: "response.create",
      response: {
        instructions: `${session.instructions}\nFor this response: ${instruction}`,
        ...(rebound ? { metadata: { director_rebound: "1" } } : {}),
        ...(questionOnly ? { tool_choice: "none" } : {}),
      },
    });
  }

  function replyToTool(callId: string, output: string) {
    answeredTools.add(callId);
    send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callId, output } });
  }

  function finish() {
    stop();
    endCall();
  }

  function startRecap() {
    recap = {};
    queuedInstruction = undefined;
    send({
      type: "session.update",
      session: { type: "realtime", audio: { input: { turn_detection: {
        type: "semantic_vad", eagerness: "low", interrupt_response: false, create_response: false,
      } } } },
    });
    send({
      type: "response.create",
      response: {
        instructions: `${session.instructions}\nFor this response: ${closingInstruction(state)}`,
        metadata: { director_closing: "1" },
        tool_choice: "none",
      },
    });
    closingTimeout = setTimeout(() => {
      log("closing playback timeout");
      finish();
    }, 15000);
    log("closing recap requested");
  }

  function decideEnding(callId: string, reason: unknown) {
    const allowed = canEnd(state, reason, lastElderText);
    if (allowed && reason !== "completed") closing = true;
    log(allowed ? "ending allowed" : "ending denied", reason);
    if (allowed) {
      replyToTool(callId, reason === "completed" ? "The app will handle the closing recap." : "Ending accepted.");
    } else {
      const instruction = `Not finished. ${nextInstruction(state)}`;
      replyToTool(callId, instruction);
      queuedInstruction = { text: instruction };
    }
  }

  function handleTool(item: RealtimeConversationItemFunctionCall) {
    const callId = item.call_id;
    if (!callId || answeredTools.has(callId) || waitingForDecline?.callId === callId) return;
    let args: { topic?: unknown; reason?: unknown; action?: unknown; detail?: unknown } | null = null;
    try {
      args = JSON.parse(item.arguments);
    } catch {
      // Missing or malformed arguments use the same guarded path as an unknown topic or reason.
    }

    if (item.name === "topic_turn") {
      const topic = state.remaining.find(({ id }) => id === args?.topic);
      const action = args?.action;
      if (!topic || (action !== "ask" && action !== "unclear")) {
        replyToTool(callId, "No change. Use a remaining topic ID and an action of ask or unclear.");
        return;
      }
      const { result, state: updated } = recordTopicAttempt(state, topic.id, action, lastElderItem);
      state = updated;
      let instruction: string;
      switch (result) {
        case "ask":
          instruction = `Ask one short question now about ${topic.id} (${topic.hint}). This question is approved. Use simpler wording if this is a retry.`;
          break;
        case "retry":
          instruction = `One answer was unclear. Request permission with topic_turn action "ask" before asking ${topic.id} once more in simpler words.`;
          break;
        case "covered-unclear":
          instruction = `Topic ${topic.id} is covered as unclear after two answers. Move on. ${nextInstruction(state)}`;
          break;
        case "limit":
          instruction = `Do not ask ${topic.id} again. If the last answer was unclear, report it using topic_turn. Otherwise move on.`;
          break;
        case "unchanged":
          // Do not request another response for a repeated report of the same elder turn.
          replyToTool(callId, "No change. Wait for a new answer before reporting another unclear turn.");
          return;
      }
      queuedInstruction = { text: instruction, questionOnly: result === "ask" };
      replyToTool(callId, instruction);
      log("topic turn", { topic: topic.id, result });
    } else if (item.name === "topic_done") {
      const detail = typeof args?.detail === "string" ? args.detail : "";
      const next = typeof args?.topic === "string" ? coverTopic(state, args.topic, detail) : state;
      const result = next === state ? "Topic unchanged." : "Topic covered.";
      state = next;
      log(result, { topic: args?.topic, remaining: state.remaining.map(({ id }) => id) });
      const instruction = nextInstruction(state);
      queuedInstruction = { text: instruction };
      replyToTool(callId, `${result} ${instruction}`);
    } else if (item.name === "end_check_in") {
      if (args?.reason === "declined" && lastElderItem && !lastElderText) {
        waitingForDecline = { callId, itemId: lastElderItem, until: performance.now() + 1200 };
        log("waiting for latest elder transcript");
      } else {
        decideEnding(callId, args?.reason);
      }
    }
  }

  function plan() {
    clearTimeout(timer);
    if (stopped || recap || speaking || generating || channel.readyState !== "open") return;

    const now = performance.now();
    if (waitingForDecline) {
      const { callId, itemId, until } = waitingForDecline;
      if (lastElderItem === itemId && !lastElderText && now < until) {
        timer = setTimeout(plan, until - now);
        return;
      }
      waitingForDecline = undefined;
      if (lastElderItem === itemId) decideEnding(callId, "declined");
      else replyToTool(callId, "The elder continued speaking. Listen before requesting an ending.");
    }

    if (playing) return;
    if (closing) {
      finish();
      return;
    }
    if (canEnd(state, "completed", "")) {
      startRecap();
      return;
    }
    if (queuedInstruction) {
      const instruction = queuedInstruction;
      queuedInstruction = undefined;
      respond(instruction.text, false, instruction.questionOnly);
      return;
    }

    const rebound = nextRebound(state, timing);
    if (!rebound) {
      if (state.rebounds >= MAX_REBOUNDS) log("rebound cap reached");
      return;
    }
    if (now < rebound.at) {
      timer = setTimeout(plan, rebound.at - now);
      return;
    }

    state = { ...state, rebounds: state.rebounds + 1 };
    if (rebound.kind === "silent") timing.questionFinishedAt = now;
    else if (rebound.kind === "interrupted") timing.interruptedAt = now;
    else timing.speechStoppedAt = now;
    log("rebound decision", { kind: rebound.kind, count: state.rebounds });
    respond(rebound.instruction, true);
    plan();
  }

  function observe(event: RealtimeServerEvent) {
    if (stopped) return;
    const now = performance.now();
    switch (event.type) {
      case "input_audio_buffer.speech_started":
        speaking = true;
        closing = false;
        queuedInstruction = undefined;
        timing.questionFinishedAt = undefined;
        lastElderItem = event.item_id;
        lastElderText = "";
        if (state.greeting === "waiting-for-reply") greetingReply = event.item_id;
        break;
      case "input_audio_buffer.speech_stopped":
        speaking = false;
        timing.speechStoppedAt = now;
        if (lastElderItem !== event.item_id) {
          lastElderItem = event.item_id;
          lastElderText = "";
        }
        if (state.greeting === "waiting-for-reply") greetingReply = event.item_id;
        break;
      case "conversation.item.input_audio_transcription.completed":
        if (event.item_id === lastElderItem) lastElderText = event.transcript.trim();
        if (event.item_id === greetingReply && event.transcript.trim()) {
          state = advanceGreeting(state, "elder-replied");
          log("opening reply heard");
        }
        break;
      case "response.created":
        mostRecentResponse = generating = event.response.id;
        if (event.response.metadata?.director_greeting) greetingResponse = event.response.id;
        if (recap && event.response.metadata?.director_closing) recap.responseId = event.response.id;
        timing = { responseStartedAt: now };
        queuedInstruction = undefined;
        break;
      case "response.done": {
        const { id, status, output, metadata } = event.response;
        if (id === generating) generating = undefined;
        if (recap) {
          if (id && metadata?.director_closing) recap.responseId = id;
          break;
        }
        if (id && id === greetingResponse) greetingCompleted = status === "completed";
        if (status === "cancelled" && id === mostRecentResponse) {
          timing.interruptedAt = now;
          closing = false;
        }
        if (status === "completed" && id && !cleared.has(id)) {
          const spoken = output?.some((item) => item.type === "message" && item.role === "assistant" &&
            item.content.some((content) => content.type === "output_audio"));
          if (spoken && !metadata?.director_rebound) normalResponses.add(id);
          for (const item of output ?? []) {
            if (item.type === "function_call") handleTool(item);
          }
        }
        break;
      }
      case "response.output_audio_transcript.done":
        if (/[?？]|(?:ไหม|มั้ย|หรือยัง|อะไร|เมื่อไหร่|เมื่อไร|อย่างไร|ยังไง|เท่าไหร่|เท่าไร|กี่|ตรงไหน|ที่ไหน)(?:บ้าง)?(?:นะ)?(?:คะ|ค่ะ)?[.\s]*$/u.test(event.transcript.trim())) {
          questions.add(event.response_id);
        }
        break;
      case "output_audio_buffer.started":
        playing = event.response_id;
        break;
      case "output_audio_buffer.stopped":
        if (playing === event.response_id) playing = undefined;
        if (recap?.responseId === event.response_id && !cleared.has(event.response_id)) {
          log("closing audio finished");
          finish();
          return;
        }
        if (event.response_id === greetingResponse && greetingCompleted &&
            state.greeting === "playing" && !cleared.has(event.response_id)) {
          state = advanceGreeting(state, "played");
          send({
            type: "session.update",
            session: { type: "realtime", audio: { input: { turn_detection: {
              type: "semantic_vad", eagerness: "low", interrupt_response: true, create_response: true,
            } } } },
          });
          log("opening greeting played");
        }
        if (normalResponses.delete(event.response_id) && state.rebounds > 0) {
          state = { ...state, rebounds: 0 };
          log("normal reply reset rebounds");
        }
        if (!speaking && event.response_id === mostRecentResponse && questions.has(event.response_id)) {
          timing.questionFinishedAt = now;
        }
        questions.delete(event.response_id);
        break;
      case "output_audio_buffer.cleared":
        cleared.add(event.response_id);
        questions.delete(event.response_id);
        normalResponses.delete(event.response_id);
        if (playing === event.response_id) playing = undefined;
        if (event.response_id === mostRecentResponse) {
          closing = false;
          timing.interruptedAt = now;
          timing.questionFinishedAt = undefined;
        }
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
      closing: closing || recap !== undefined,
    };
  }

  return { start, observe, stop, progress };
}
