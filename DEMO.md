# Doo demo and quick tutorial

## Start fresh

```bash
make seed
make dev
```

Open <http://127.0.0.1:3000>. The data is synthetic. `make seed` resets it; the **Simulate next day** button can be pressed repeatedly without duplicating that date.

## Three-minute demo

1. **Open the care dashboard.** Choose “I’m on the care team.” The queue ranks the eight elders using the shared rules. ยายสมศรี is the lead story: several low-mood days plus missed medicine put her first. The queue also shows a recent fall, three unanswered calls, and a refill reminder.
2. **Open ยายสมศรี’s profile.** Review her recent call summaries, 7- and 30-day medicine adherence, refill countdown, mood line, and open flags. The chart caption says the trend is not a diagnosis.
3. **Open the family view.** Select “I’m family.” The page opens in Thai and shows the call summary, daily digest (when consented), suggestions, medicine updates, mood, and flags. Use the language button in the top bar to switch the full interface to English. The family page uses the same care signals, but does not show a score.
4. **Show the elder’s sharing choices.** In the Family sharing & consent panel, choose a sibling and toggle access to summaries, medicines, mood, flags, transcripts, weekly digests, and daily digest. Save. The API omits denied sections; switch to a sibling without that permission to see the restricted view. Daily digest content is also limited by each matching section permission.
5. **Advance one day.** Click **Simulate next day** from the care dashboard. New mock call and dose records appear, and the queue refreshes. Click it again to show that the same day is not duplicated.
6. **Point out Palm’s call-agent slot.** The dashboard has a marked integration slot. Palm can mount the phone/call experience there without moving Pand’s rules, seed, or consent files.

## Quick tutorial

- **Care team:** `/care` → select an elder in the left care circle → review reasons, call history, medicine status, mood trend, and flags. Use the date picker in **Medication journal** to review a day and correct a scheduled dose to taken, missed, or unlogged. Use **Mark contacted** to record a human check-in. Resolve an alert from its row.
- **Family:** `/family/somsri` → choose a sibling identity for the demo → read only the sections that sibling can access. Use the top-bar language button to switch the full interface between Thai and English.
- **Family consent:** on `/family/somsri`, use **Family sharing & consent** to set each sibling’s permissions. Every family API response is filtered by the backend; the frontend does not decide access.
- **Seed/reset:** `make seed` returns the demo to its initial story.
- **Simulate:** `make simulate-next-day` or press the dashboard button to add today's deterministic records once.
- **Health/API:** <http://127.0.0.1:8000/health> and <http://127.0.0.1:8000/docs>.

## Demo limits

- There is no production login; the contact selector is a local demo identity.
- There is no live phone call in Pand’s dashboard slice yet. The phone page and call panel belong to Palm’s integration.
- Red-flag matching is ready, but its active Thai phrase list remains empty pending the owner’s reviewed wording.
- Seeded records are synthetic. Mood history reuses the repository's precomputed `ser_engine` demo timeline.
