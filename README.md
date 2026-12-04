# UKNPDPD Planner Baby

A personal study planner for the UKNPDPD (formerly UKMPPD) CBT, running from 1 Dec 2026 to the exam (default 28 Feb 2027).
It's a plain HTML/CSS/JS app with no build step, hosted on GitHub Pages. Your logs are stored in Supabase so your phone and laptop stay in sync, and it keeps working offline.

## What the plan does
Final timeline (UKNPDPD Periode 1, Feb 2027). Dates can be changed in Settings and the plan rebuilds.

| Dates | What happens |
|---|---|
| 1–19 Dec | Afternoon lectures (3–4 h): one Medsense part per weekday, quick questions after it, Saturday practice, light Sunday |
| 21 Dec – 1 Jan | Full days: one part a day plus its questions. Sat 26 Dec is catch-up + mixed questions (no TOs in December) |
| 2–7 Jan | Review days: rewatch only what you're stuck on + 60–80 Q, two subjects a day. Material done Thu 7 Jan |
| 8 Jan – 6 Feb | Full TO + review five days a week (start 07:00, like the real CBT). Wednesday = drill + 2 h OSCE practice with your partner. Sunday light |
| Sat 23 / Sun 24 / Mon 25 Jan | Light day → official Try Out CBT → deep review + re-sort your tiers |
| 8–13 Feb | Taper (Ramadan, ~3 h): one Priority subject a day + printed error log. CBT connection test 10 Feb |
| Sun 14 Feb, 07:00 | CBT |
| 15–19 Feb | OSCE block: checklists, timed stations by system with your partner, full mock on 19 Feb |
| Sat 20 Feb | OSCE (held 20–22 Feb) |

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
- **Practice / TO:** tap **+ Log** → **Score** (bottom right, on every screen) or use the log card on Today. Choose Practice set or TO score, enter questions and correct, then **Save**. You can log TOs before 1 Dec too.
- **Tiers:** tap a tier chip (on Today, Stats or Settings) to switch Priority / Strengthen / Maintain.
- **Theme:** the moon/sun button switches dark and light mode; Settings → Appearance has Auto. There's an optional timer on practice and TO steps.
- **Anki:** enter cards done. Only fill in backlog if there is one.
- **Energy:** tap 1 to 5.
- **Log a miss while doing questions:** tap **+ Log** → **Miss**, type one line, tap **Add to error log**. The sheet stays open for the next one.
- **Error log:** one short line per miss, e.g. "Kriteria endocarditis". Tap the pencil to edit an entry.
- **Print / PDF:** Errors → **Print / PDF**. Choose Open, Rewatch or All, group by subject or by reason, then **Print / Save PDF**. On iPhone/iPad, tap Print, then Save to Files or Share. Tap **Rewatch** on concepts you still don't get; they appear on that subject's next review day.
- **Review today:** up to 3 open error-log items a day. Tap **Solid** (comes back in 3, 7, 14, then 30 days) or **Again** (tomorrow).
- **Sundays:** read the weekly recap and pick next week's repair targets.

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
| Subject 85%+ on two separate days | Move it to Maintain |
| Energy 2 or lower for 3 days | Cut question targets by about 40% for 48 hours |
| Last week's blocks below 80% | Lower this week's targets by about 13% |
| Anki backlog | New cards to 0 until it clears |

## Changing the plan
- **Calendar → tap a Phase 2 day** to switch it between a TO day, drill day or light day, or to change the drill subjects.
- **Settings:** exam date, when material study ends, Ramadan dates, TO length, and Anki target.
- **Settings → Undo all accepted changes** returns to the default plan.

## Backups
**Settings → Export JSON** downloads everything. **Import JSON** restores it.

## Updating the app
After changing files, bump `VERSION` in `sw.js` (for example to `ukmppd-v2`) so phones pick up the new version.

## Files
```
index.html            app shell
css/styles.css        design (style A, light + dark)
js/config.js          your Supabase URL + anon key
js/schedule.js        rules that generate the day-by-day plan
js/stats.js           accuracy, weekly stats, suggestion rules
js/store.js           local cache + Supabase sync
js/app.js             screens
supabase/schema.sql   tables + Row Level Security
sw.js, manifest.webmanifest, icons/   installable / offline
```

Note: the 66.4% line on the TO chart is the MCQs-CBT pass mark from the February 2026 period. It's shown for reference only; pass marks are set per period.
