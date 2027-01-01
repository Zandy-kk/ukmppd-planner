# UKNPDPD Planner Baby

A personal study planner for the UKNPDPD (formerly UKMPPD) CBT, running from 1 Dec 2026 to the exam (14 Feb 2027).
It's a plain HTML/CSS/JS app with no build step, hosted on GitHub Pages. Your logs are stored in Supabase so your phone and laptop stay in sync, and it keeps working offline.

## What the plan does
Final timeline (UKNPDPD Periode 1, Feb 2027). Dates can be changed in Settings and the plan rebuilds.

| Dates | What happens |
|---|---|
| 1–19 Dec | Afternoon lectures (3–4 h): one Medsense part per weekday, quick questions after it, Saturday practice, light Sunday |
| 21 Dec – 1 Jan | Full days: one part a day plus its questions (60–80, from 28 Dec 40–50). Sat 26 Dec is catch-up + mixed questions (no TOs in December) |
| Sat 2 Jan | First full TO, to see what the review week should repair |
| 3–5 Jan | Kompre practice: one timed set of 100 (120 minutes, inside the planner), a quick scan of that day's question banks (PDFs with the key at each question), then redo the wrong ones |
| Wed 6 Jan | Kompre UB (university exam), rest afterwards |
| 7, 8 and 11 Jan | Review days: rewatch only what you're stuck on + 100–120 Q, two subjects a day (ObGyn + Peds, Hema + Endo, Derm + Neuro) |
| 9 Jan – 6 Feb | Full TO + review up to four days a week (start 07:00, like the real CBT). Drill days for the subjects that would otherwise not come back: 9 Jan Pulmo + Surgery, 16 Jan ENT + Ophtha, 21 Jan Nephro + Peds, 30 Jan Rheum + Psych, 6 Feb Forensic + Public Health. Wednesday = drill + 2 h OSCE practice with your partner. Sunday light |
| Sat 23 / Sun 24 / Mon 25 Jan | Light day → official Try Out CBT → deep review + re-sort your tiers |
| 8–13 Feb | Taper (Ramadan, ~1.5 h): one short timed set on a Priority subject a day + due cards. CBT connection test 10 Feb |
| Sun 14 Feb, 07:00 | CBT |
| 15–19 Feb | OSCE block: checklists, timed stations by system with your partner, full mock on 19 Feb |
| Sat 20 Feb | OSCE (held 20–22 Feb) |

**Review + error log** is a step for TOs only. On other days you check answers as part of the question set.

The countdown runs to the CBT and switches to the OSCE once the CBT starts. **Coming up** on Today lists deadlines (Try Out registration closes 15 Jan, UKNPDPD registration 11–20 Jan, payment by 22 Jan, connection tests); tap the circle when you've done one.

## Setup: about 20 minutes, one time only

### 1. Create the Supabase project
1. Go to https://supabase.com and sign up (free).
2. Click **New project**:
   - Name it `ukmppd-planner`.
   - Choose region **Southeast Asia (Singapore)**.
   - Set a database password and save it somewhere private. **Never put it in this repo or share it.**
3. Wait about a minute for the project to finish starting.

### 2. Create the tables
1. In the left menu, open **SQL Editor** and click **New query**.
2. Open `supabase/schema.sql` from this repo, copy all of it, paste it in, and click **Run**.
3. You should see "Success. No rows returned".

This creates 3 tables. It also turns on Row Level Security, which means only your signed-in account can read or write your rows.

For the Kompre practice sets, run `supabase/practice.sql` the same way (see **Practice sets** below).

### 3. Create your login
The app uses email + password, so it never has to send you an email.

1. Go to **Authentication → Users**, click **Add user → Create new user**.
2. Enter your email and a password, tick **Auto Confirm User**, and click **Create user**.
3. Recommended: go to **Authentication → Sign In / Providers** and switch off **Allow new users to sign up**. Then nobody else can create an account in your project.

You don't need to touch **Emails → Templates**. On the free plan they can't be edited without custom SMTP, and this setup doesn't need them.

### 4. Put your keys in the app
1. In Supabase, go to **Project Settings → API** (or **API Keys**) and copy two values:
   - the **Project URL**, which looks like `https://abcd1234.supabase.co`
   - the **anon / publishable** key
2. Open `js/config.js` and replace the two placeholders with them.
3. Commit the change.

The anon/publishable key is designed to be public; the RLS rules from step 2 protect your data. **Do not** use the `service_role` / secret key anywhere.

### 5. Switch on GitHub Pages
1. In the repo, go to **Settings → Pages**.
2. Under **Source**, choose **Deploy from a branch**, then branch `main`, folder `/ (root)`, and click **Save**.
3. After about a minute, your link appears at the top: `https://<your-username>.github.io/<repo-name>/`

### 6. Connect the link to Supabase (optional)
In **Authentication → URL Configuration**, set **Site URL** to your GitHub Pages link. Password sign-in works without this, but it keeps Supabase's settings tidy.

### 7. Sign in on both devices
1. Open the link on your laptop and sign in with the email and password from step 3.
2. Do the same on your phone.
3. On iPhone, tap Share → **Add to Home Screen**. On Android, open the ⋮ menu → **Install app**.
4. Test the sync: tick a block on your phone, then reload on your laptop. The tick should be there.
5. Finally, go to **Settings → Reset logs** to clear the test data.

## Daily use (under 1 minute of logging)
- **Steps:** tick each step when it's done. Saving a practice set or TO score ticks its step for you.
- **Practice / TO:** use **Log a score** on Today (**Log result** on a step opens it with the subject filled in), or tap **+ Log** → **Score** on any other screen or on the phone. Choose Practice set or TO score, enter questions and correct, then **Save**. You can log TOs before 1 Dec too.
- **Tiers:** tap a tier chip (on Today, Stats or Settings) to switch Priority / Strengthen / Maintain.
- **Theme:** the moon/sun button switches dark and light mode; Settings → Appearance has Auto. There's an optional timer on practice and TO steps.
- **Medcards:** connect it once (see below) and there is nothing to enter: the step shows cards done and due, and ticks itself when Medcards says today is finished. Not connected: tick the step yourself and enter cards done.
- **Carried over:** missed lectures come first. **Combine them** joins older question sets into one mixed set of up to 60 questions; **Undo** brings the separate sets back.
- **Energy:** tap 1 to 5.
- **Quick miss:** type 2–3 letters of the topic, tap it, done. Go straight on with the next one; **Undo** is next to each. Those cards come back first in Medcards from the next day. **Type a note instead** is there for anything that isn't in the list, and is all you see when Medcards isn't connected.
- **Error log:** one short line per miss, e.g. "Duke criteria for endocarditis". Tap the pencil to edit an entry.
- **Print / PDF:** Errors → **Print / PDF**. Choose Open, Rewatch or All, group by subject or by reason, then **Print / Save PDF**. On iPhone/iPad, tap Print, then Save to Files or Share. Tap **Rewatch** on concepts you still don't get; they appear on that subject's next review day.
- **Review today:** up to 3 open typed notes a day (missed topics come back as cards in Medcards instead). Tap **Solid** (comes back in 3, 7, 14, then 30 days) or **Again** (tomorrow).
- **Sundays:** read the weekly recap and pick next week's repair targets.

## Medcards
**Settings → Medcards:** sign in once per device with the Medcards account. It is separate from the planner's own sign-in, and **Disconnect** only signs out this device.

- Medcards decides the goal, when a day is finished and the streak (10 cards a day, 2 restores a week). The planner only shows them.
- A day runs from 04:00 to 04:00 WITA in both apps. Older logs keep the date they were saved under.
- Offline, or if Medcards can't be reached: tick by hand. Topics can still be searched, and misses wait on the device and are sent later.
- Missed topics are saved in the planner's own error log (`error_items`, with `topicId`, `deck` and `on`), so no database change is needed.

## Practice sets
On 3, 4 and 5 Jan the step **Kompre set 1, 2 or 3** has a **Start** button: 100 questions, 120 minutes, one question at a time.

- **Pause**, or going back to the plan, stops the clock and hides the questions; **Resume** goes on with the time that was left, also days later or on another device. Without a pause the countdown follows the clock, so a reload or a locked phone doesn't stop it.
- If two devices disagree, the last act counts: work on one of them ends a pause the other one started, and only working time is used up.
- Answers are saved on the device and synced with the day's log; the same set can be continued on another device.
- The whole set comes down before the clock starts, so a short loss of connection is fine.
- The key shows only after finishing: score, time, score per subject, and every question with its reason and, where the set has one, a line on why the strongest wrong option is wrong. The score is logged as `Kompre set N` and the step ticks itself.
- **Redo the wrong ones** is an untimed round on that device. It never changes the first score.
- The questions are **not in this repository**, which is public. They are in the private table `kompre_sets` and the private bucket `kompre`, readable only by the account they were uploaded for. Nobody can write there from the app.

## Changing a day (Not feeling today's plan?)
- **Swap subject:** pick one of 3 suggestions from the coming week, or **study any subject today**: if that subject has a matching day later in the plan they swap (a warning shows if today's subject moves more than a week); if not, today becomes a questions day for it. The app suggests the best options (weakest, Priority, soonest). The subject you moved is then **locked** on its new day so it can't slip again. Lecture parts always stay in order. Swapping turns off once you've ticked a step on that day (so ticks never land on the wrong subject).
- **Just a TO today / Questions only / Light day:** today's planned work moves to the next **Sunday**, which becomes a catch-up day.
- **Undo** is always available on the changed day.
- **Week goals** (lecture parts, questions, TOs) sit next to "The road to CBT" on Today and warn you when lectures fall behind.
- On TO days the review time adjusts to your score (about 1.5–2 min per miss).

## Suggestions (you decide)
The app checks your numbers and suggests changes. Nothing changes until you tap **Accept**.

| Rule | Suggestion |
|---|---|
| Subject below 70% over its last sets | Move it to Priority (more review and drill slots) |
| Subject missed much more often than the others in the last 2 weeks | Move it to Priority |
| Subject 85%+ on two separate days | Move it to Maintain |
| Energy 2 or lower for 3 days | Cut question targets by about 40% for 48 hours |
| Last week's blocks below 80% | Lower this week's targets by about 13% |
| Cards still due (only when entered by hand) | Clear them before new cards |

## Changing the plan
- **Calendar → tap a Phase 2 day** to switch it between a TO day, drill day or light day, or to change the drill subjects.
- **Settings:** exam date, when material study ends, Ramadan dates, TO length, and cards per day.
- **Settings → Undo all accepted changes** returns to the default plan.

## Backups
**Settings → Export JSON** downloads everything. **Import JSON** restores it.

## Updating the app
After changing files, bump `VERSION` in `sw.js` (for example to `ukmppd-v2`) so phones pick up the new version.

## Files
```
index.html            app shell
css/styles.css        design (style A, light + dark)
js/config.js          your Supabase URL + anon key, and the public Medcards address + key
js/schedule.js        rules that generate the day-by-day plan
js/stats.js           accuracy, weekly stats, suggestion rules
js/store.js           local cache + Supabase sync
js/medcards.js        link to Medcards: status, topics, missed topics
js/quiz.js            practice sets: time, score, putting two devices together
js/practice-data.js   practice sets: loading, copy on this device
js/practice.js        practice sets: the window itself
js/app.js             screens
supabase/schema.sql   tables + Row Level Security
supabase/practice.sql private table and bucket for the practice sets
tests/                node --test tests/*.test.mjs · node tests/serve.mjs starts a local copy with a stand-in for Medcards
sw.js, manifest.webmanifest, icons/   installable / offline
```

Note: the 66.4% line on the TO chart is the MCQs-CBT pass mark from the February 2026 period. It's shown for reference only; pass marks are set per period.
