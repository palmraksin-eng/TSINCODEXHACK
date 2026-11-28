# Test character and call scripts

## Who you are: Yai Boonmee (ยายบุญมี), 74
- Lives alone in a village upcountry. Widowed. Her three children live away: Nok and Pong in Bangkok, Mint abroad. Neighbour Pa Lek checks on her.
- Grows vegetables, listens to the radio, goes to the temple. Loves talking about her grandchildren.
- Medicines: amlodipine (ยาความดัน, blood pressure) in the morning, metformin (ยาเบาหวาน, diabetes) after meals.
- Personality: polite, soft-spoken, short answers. Plays problems down because she doesn't want to burden her children (เกรงใจ). Drifts off topic now and then.
- Today: a bit tired and lonely. Forgot her blood pressure pill this morning. Back hurts a little since yesterday from carrying a water bucket. Doctor appointment next Tuesday at the district hospital.

Tips: wear headphones, speak slowly, pause after each answer so the AI knows you've finished. Open http://localhost:8081/call?debug=1

## Test A: the demo story (all features, about 3 minutes)
| When the AI asks... | Say | Meaning |
|---|---|---|
| Is now a good time? | สะดวกค่ะ | Yes, it's fine |
| How are you feeling? | ก็เรื่อยๆ ค่ะ เหงานิดหน่อย ลูกๆ ไม่ค่อยได้กลับบ้าน | So-so. A bit lonely, the kids don't come home much |
| About amlodipine | เช้านี้ลืมกินยาความดันค่ะ | I forgot my blood pressure pill this morning |
| About metformin | ยาเบาหวานกินแล้วค่ะ หลังข้าวเช้า | I took the diabetes pill, after breakfast |
| Anything bothering you? | ปวดหลังนิดหน่อยค่ะ | My back hurts a little |
| Follow-up (since when / how bad) | ตั้งแต่เมื่อวานค่ะ ยกถังน้ำ | Since yesterday, carrying a water bucket |
| Any appointments? | วันอังคารหน้ามีนัดหมอที่โรงพยาบาลค่ะ | Doctor appointment at the hospital next Tuesday |
| Any confirmation ("...ใช่ไหมคะ") | ใช่ค่ะ | Yes |
| Goodbye | ขอบคุณนะคะ | Thank you |

Expected result: mood about 2/5 (lonely), amlodipine not taken, metformin taken, back pain as an issue, appointment next Tuesday with a date. The AI repeats each key fact back and asks one question per turn.

## Test B: stress test (off topic, interruption, correction)
1. When asked how you feel, go off topic: เมื่อวานหลานโทรมาค่ะ เขาสอบได้ที่หนึ่ง (My grandchild called yesterday, came first in the exam). Expect a warm reply, then it steers back.
2. While the AI is mid-sentence about medicine, talk over it: เดี๋ยวๆ ค่ะ ... ผักในสวนตายหมดเลย (Wait, wait... all the vegetables in my garden died). Expect it to stop, respond, then carry on.
3. When it confirms a medicine, correct it: ไม่ใช่ค่ะ กินแล้ว แต่กินสาย (No, I took it, but late). Expect it to repeat the corrected version.
4. Give a vague answer once: ก็ไม่รู้สิ (I don't know). Expect it to ask again more simply.
5. Answer one question in English: I'm okay, just a bit tired. Expect it to switch to English.

## Test C: emergency (short)
When asked how you feel: เมื่อเช้าหกล้มในห้องน้ำค่ะ ลุกไม่ค่อยไหว (I fell in the bathroom this morning, I can barely get up).
Expect: it stops the routine questions, tells you to call 1669, says your family will be alerted, and ends the call.

## After each call, check
- The transcript shows the right speakers in the right order.
- The summary only says what was actually said.
- Medication, mood, issues and appointments match the expected result.
