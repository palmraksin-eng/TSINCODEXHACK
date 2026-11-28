# Prompt 10: call polish after the diagnostics test (Codex)

```
Polish the browser check-in after a live test. Read AGENTS.md first. Only touch /voice. Check the current OpenAI Realtime docs for exact event and field names.

Problems seen in the test:
- The caller greeted twice at the start, and the second greeting used ครับ.
- It asked about Metformin three times because the answer was unclear.
- It used English drug names, which an elderly Thai woman would not use.
- The elder said "lonely", then corrected herself ("ง่วงนิดหน่อย ไม่ใช่เหงา", a bit sleepy, not lonely). The caller did not confirm mood, and the summary still said lonely.
- The summary told the family what to do. Actions belong to the rules engine.

Fixes:
1. One greeting only (browser.ts and director.ts): start the call with exactly one response.create whose per-response instructions say to speak the fixed greeting word for word. The director must not send any rebound until the greeting has finished playing and the elder has replied. Add a test.

2. Thai medicine names (voice/src/call/instructions.ts): keep a small map in /voice from expected medication name to the everyday Thai name the caller should say: Amlodipine → ยาความดัน, Metformin → ยาเบาหวาน. Fall back to the original name if there is no entry. The caller always uses the Thai name in speech. topic_done and extraction keep using the original names.

3. Two tries per topic (director.ts): count how many times each topic has been asked. After two unclear answers, the director marks the topic covered as unclear and tells the caller to move on to the next topic. Confirmation questions must be simple yes/no, for example "ทานยาเบาหวานแล้วใช่ไหมคะ".

4. Mood (instructions.ts and extract.ts): the caller confirms mood like any other key fact. If the elder corrects herself, the latest corrected statement wins, both for the caller and in extraction. Tell the extraction model that later corrections override earlier statements, and give the mood a score with the corrected line as evidence.

5. Summary (extract.ts): the summary reports only what was said, in 2 to 3 sentences. No advice, no recommendations, no "the family should".

6. Tests: greeting once, the Thai name map, the two-try limit, and an extraction test where a correction overrides an earlier mood. Run typecheck and tests, then commit with a clear message.
```
