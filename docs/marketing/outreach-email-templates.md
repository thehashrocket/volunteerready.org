# VolunteerReady Outreach Emails — Batch 1 (Central Valley + Sacramento animal welfare)

Rewritten from `volunteerready_outreach_cleaned.csv`. Ready-to-send drafts now live in
`volunteerready_outreach_rewritten.csv` (columns: **Tailored Subject Line**, **Tailored Email Draft**,
**Short Phone Script**). The old `Email Draft` column has been neutralized so the obsolete version
doesn't get sent by mistake.

Angle per your call: **lead with time saved**, no compliance or background-check pitch in the cold
email. Save that for the call.

## What was wrong with the originals (and is now fixed)

- **A broken template variable shipped in all 34 drafts:** "Your nonprofit page pain points line up
  closely with animal welfare teams." Removed.
- **Internal strategy notes pasted into the body** as if they were copy ("...the strongest fit may
  be: Position the app as a way to...", "...the use case I'd want to explore is: Application queue,
  auto-scored screening..."). Removed.
- **Free-plan claims, checked against the live /pricing page (Nov 29):** Free has no volunteer,
  opportunity or team-member caps. It includes custom screening forms, shift scheduling and
  attendance, portable credentials, a roster CSV export, an audit log and role-based access.
  Starter ($49/mo) adds reusable shift templates; Pro ($149/mo) adds Checkr/Sterling background
  checks at provider cost and the analytics dashboard. (An earlier version of this note said Free
  was capped at 3 opportunities / 3 team members and had no audit log; both are out of date.)
  The source of truth is `PLAN_FEATURES` in `src/server/domain/billing.ts`.
- **"Nonprofit app" pitched to government:** 13 of 34 are city/county shelters run by PDs or sheriffs.
  Those emails no longer call it a "nonprofit app" or assume a self-serve signup; they offer a free
  setup and a 15-minute conversation.
- **AI tells removed:** no em-dashes, no four-item list pile-ups, no identical openers across
  segments, no "a animal rescue" grammar errors. Length cut from 200+ words to ~90–130.
- **Two conflicting draft columns** collapsed into one.

## Sending notes

- Booking link in every email: `https://calendar.app.google/yvbL6zwB2imBKXms9`. Confirm it's the one
  you want before the batch goes out.
- Signature is `Jason Shultz / Founder, VolunteerReady / volunteerready.org`. Swap the last name or add
  a phone number if you prefer.
- **Phone-first (no public email):** Oakdale Animal Services, Westside Animals for Adoption, San
  Joaquin County Animal Services, Lathrop Animal Center, Animal Friends Connection, Animal Protection
  League, Front Street (Sacramento, via 311). Use the Short Phone Script, get a direct email, then send
  the matching segment template below.
- Follow up once after 3–5 business days, a second time after 10–14 if it's a strong fit.

---

## Segment templates

Replace `{Org}` with a short, natural name (e.g. "Tracy Animal Services", "the Humane Society"),
`{County}` with the county, and `{Name}` with a person if you have one (otherwise "there").

### 1. Municipal / county shelter

**Subject:** A simpler way to coordinate {Org}'s volunteers

```
Hi {Name},

I'm Jason, founder of VolunteerReady. I built it after watching shelter staff lose hours every week to volunteer and foster coordination: applications sitting in a shared inbox, shifts run over text, sign-ins on paper.

It puts intake, scheduling, and attendance in one place, so the team at {Org} spends less time on logistics and more with the animals.

There's a free plan (no credit card), and I'll set you up myself. I'm reaching out to a few {County} County shelters right now and would value 15 minutes to hear how you currently handle volunteers and fosters.

Worth a quick call? You can grab a time here: https://calendar.app.google/yvbL6zwB2imBKXms9

Thanks for the work you do,
Jason Shultz
Founder, VolunteerReady
volunteerready.org
```

### 2. Nonprofit shelter / humane society

**Subject:** Volunteer intake at {Org} without the spreadsheets

```
Hi {Name},

I'm Jason, founder of VolunteerReady. I built it for small nonprofit teams that run on volunteers and fosters but lose half the week to coordinating them.

It handles applications, shift sign-ups, and attendance in one place, so {Org} can move someone from "interested" to "scheduled" without the back-and-forth.

The plan is free to start, no credit card, and I'll set you up personally. I'm reaching out to a few {County} County groups this month and would love 15 minutes to learn how you run volunteers and adoption events today.

Open to a quick call? Here's my calendar: https://calendar.app.google/yvbL6zwB2imBKXms9

Thanks for everything you do,
Jason Shultz
Founder, VolunteerReady
volunteerready.org
```

### 3. Animal rescue / foster network (all-volunteer)

**Subject:** A lighter way to wrangle fosters and volunteers

```
Hi {Name},

I'm Jason, founder of VolunteerReady. Most rescues I talk to run entirely on volunteers and fosters, with coordination living in group texts and a spreadsheet someone forgets to update.

VolunteerReady keeps intake, foster and volunteer scheduling, and follow-up in one place, so nothing slips when you're juggling it on nights and weekends.

It's free to start, no credit card, and I'll help {Org} get set up myself. Could I borrow 15 minutes to hear how you coordinate fosters right now?

My calendar's here: https://calendar.app.google/yvbL6zwB2imBKXms9

Thanks for the lives you're saving,
Jason Shultz
Founder, VolunteerReady
volunteerready.org
```

### 4. Cat rescue / TNR / foster network

**Subject:** Keeping fosters and TNR volunteers organized

```
Hi {Name},

I'm Jason, founder of VolunteerReady. Cat rescues tend to have the trickiest coordination problem: lots of fosters and TNR volunteers spread out, and no single place to see who's covering what.

VolunteerReady puts foster and volunteer intake, sign-ups for clinics and adoption events, and follow-up in one place, so {Org} isn't tracking it all by text and memory.

Free to start, no credit card, and I'll set your team up myself. I'm connecting with a few {County} County rescues this month. Could I get 15 minutes to hear how you run things?

Grab a time here: https://calendar.app.google/yvbL6zwB2imBKXms9

Thanks for the work,
Jason Shultz
Founder, VolunteerReady
volunteerready.org
```

### 5. Dog rescue / foster network

**Subject:** A simpler setup for fosters, transport, and events

```
Hi {Name},

I'm Jason, founder of VolunteerReady. Foster-based dog rescues live and die by coordination: who's fostering, who can transport, who's covering the next adoption event.

VolunteerReady keeps volunteer and foster intake, scheduling, and attendance in one place, so {Org} can fill those slots without chasing people down.

It's free to start, no credit card, and I'll get you set up personally. Could I grab 15 minutes to learn how you coordinate fosters and events today?

Here's my calendar: https://calendar.app.google/yvbL6zwB2imBKXms9

Thanks for what you do,
Jason Shultz
Founder, VolunteerReady
volunteerready.org
```

### 6. Animal sanctuary

**Subject:** Coordinating sanctuary shifts in one place

```
Hi {Name},

I'm Jason, founder of VolunteerReady. Sanctuaries have a different rhythm than shelters: the same animals every day, which means regular volunteer shifts for feeding, cleaning, and care that someone has to keep staffed.

VolunteerReady lets volunteers see open shifts and sign up themselves, and shows you attendance at a glance, so {Org} isn't rebuilding the schedule every week.

Free to start, no credit card, and I'll set your team up myself. Could I get 15 minutes to hear how you handle your volunteer rotation now?

My calendar's here: https://calendar.app.google/yvbL6zwB2imBKXms9

Thanks for the care you give,
Jason Shultz
Founder, VolunteerReady
volunteerready.org
```

---

## Fully personalized — named contacts

### Jennifer Bender — Lodi Animal Services (Animal Services Supervisor)

**Subject:** A simpler way to coordinate Lodi's shelter volunteers

```
Hi Jennifer,

I'm Jason, founder of VolunteerReady. I built it after watching shelter staff lose hours every week to volunteer and foster coordination: applications in a shared inbox, shifts run over text, sign-ins on paper. As the one supervising it at Lodi, I'd guess a lot of that lands on you.

VolunteerReady puts intake, scheduling, and attendance in one place, so your team spends less time on logistics and more with the animals.

There's a free plan (no credit card), and I'll set you up myself. I'm reaching out to a few San Joaquin County shelters right now and would value 15 minutes to hear how you currently handle volunteers and fosters.

Worth a quick call? Grab a time here: https://calendar.app.google/yvbL6zwB2imBKXms9

Thanks for the work you do,
Jason Shultz
Founder, VolunteerReady
volunteerready.org
```

### David — Pets & Pals Animal Shelter

**Subject:** Volunteer intake at Pets & Pals without the spreadsheets

```
Hi David,

I'm Jason, founder of VolunteerReady. I built it for small nonprofit shelters that run on volunteers and fosters but lose half the week to coordinating them.

It handles applications, shift sign-ups, and attendance in one place, so Pets & Pals can move someone from "interested" to "scheduled" without the email tag.

Free to start, no credit card, and I'll set your team up myself. I'm reaching out to a few San Joaquin County shelters this month and would love 15 minutes to hear how you run volunteers and adoption events today.

Open to a quick call? My calendar's here: https://calendar.app.google/yvbL6zwB2imBKXms9

Thanks for everything you do,
Jason Shultz
Founder, VolunteerReady
volunteerready.org
```

### Annette — Sacramento County Bradshaw Animal Shelter

**Subject:** Cutting volunteer admin at Bradshaw

```
Hi Annette,

I'm Jason, founder of VolunteerReady. A shelter the size of Bradshaw moves a lot of volunteers, fosters, and event help, and most of that coordination still runs across inboxes, texts, and spreadsheets.

VolunteerReady pulls intake, scheduling, and attendance into one place so your staff spends less time chasing it down.

There's a free plan to start (no credit card), and I'll set you up myself. Could I get 15 minutes to hear how your team handles volunteers and fosters today?

Here's my calendar: https://calendar.app.google/yvbL6zwB2imBKXms9

Thanks for the work you do,
Jason Shultz
Founder, VolunteerReady
volunteerready.org
```

### Jennifer — Sacramento SPCA

**Subject:** A faster way to handle SPCA volunteer intake

```
Hi Jennifer,

I'm Jason, founder of VolunteerReady. The Sacramento SPCA runs one of the busier volunteer and foster programs in the region, which usually means a lot of coordination spread across inboxes and spreadsheets.

VolunteerReady keeps applications, shift sign-ups, and attendance in one place, so your team can spend less time on logistics and more on volunteers and animals.

It's free to start (no credit card), and I'll help you get set up personally. Could I borrow 15 minutes to learn how your program runs today?

My calendar's here: https://calendar.app.google/yvbL6zwB2imBKXms9

Thanks for all you do,
Jason Shultz
Founder, VolunteerReady
volunteerready.org
```

### Barbara — LapCats

**Subject:** Keeping LapCats' fosters and volunteers organized

```
Hi Barbara,

I'm Jason, founder of VolunteerReady. Cat rescues like LapCats usually have the trickiest coordination: fosters and volunteers spread all over, and no single place to see who's covering what.

VolunteerReady puts foster and volunteer intake, sign-ups for adoption events, and follow-up in one place, so it's not all living in texts and your memory.

Free to start, no credit card, and I'll set you up myself. Could I get 15 minutes to hear how you coordinate fosters and events now?

Grab a time here: https://calendar.app.google/yvbL6zwB2imBKXms9

Thanks for the work,
Jason Shultz
Founder, VolunteerReady
volunteerready.org
```

---

## Short phone script (for the phone-first list)

```
Hi, this is Jason with VolunteerReady. I build software that helps animal shelters and rescues
coordinate volunteers and fosters in one place instead of inboxes and spreadsheets. Who's the best
person to talk to about volunteer coordination? There's a free plan and I'll set your team up
personally. I'd love 15 minutes to hear how {Org} handles it today.
```
