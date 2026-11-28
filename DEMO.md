# Doolae (ดูแล) demo walkthrough

Follow the [setup in the README](README.md#try-the-demo). Open [Somsri’s family dashboard](http://127.0.0.1:3000/family/somsri) in one tab and the [care team dashboard](http://127.0.0.1:3000/care) in another. Both open in Thai. Use the top bar to switch to English.

## Seeded demo

1. In the family view, show **Latest call**, the **Medication calendar**, and **Daily digest** on one page.
2. In **Family sharing & consent**, switch between the two sibling previews. The default son’s view omits medication details. The API filters each sibling’s view.
3. In the care team view, show **Today’s plan**, the follow-up queue, and Somsri’s call history. **Message family** and **Ask volunteer to visit** demonstrate the handoff with synthetic data.
4. Use **Simulate next day** to add a synthetic call and dose reports. Refresh Somsri’s family view to show the update.

## Live browser call

Start the optional voice server and open [the browser check-in in fast mode](http://localhost:8081/call?pace=fast). Open the family view as Somsri’s daughter. To show a before-and-after on a fresh checkout, seed before the call and leave **Simulate next day** for a separate run.

Click **Start check-in call** and play the elder using fictional details. Answer the questions in the order they come up.

| If asked about | Sample Thai reply |
| --- | --- |
| Whether now is a good time | สะดวกค่ะ |
| How you feel | ก็เรื่อย ๆ ค่ะ เหงานิดหน่อย ลูก ๆ ไม่ค่อยมาเจอ |
| Blood pressure medicine | วันนี้ลืมกินยาความดันค่ะ |
| Diabetes medicine | กินยาเบาหวานแล้วค่ะ หลังข้าวเช้า |
| Anything bothering you | ปวดหลังนิดหน่อยค่ะ |
| Appointments | วันอังคารหน้ามีนัดหมอที่โรงพยาบาลค่ะ |

Wait for **Check-in saved**, then refresh the family dashboard. Show the new latest call, select the call date in the medicine calendar to see the two **Reported in call** entries, then show the daily digest. The browser check-in also shows the extracted appointment and its quoted timing.

All demo data is synthetic. The voice page sends microphone audio to OpenAI during the check-in and saves a text transcript locally. No calls or messages are sent to real people.
