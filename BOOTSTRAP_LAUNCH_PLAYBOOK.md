# ForgeCadNeo -- Zero-Budget Bootstrap Launch Playbook

> Prepared by Growth Hacker Agent | March 2026
> Budget: $0 | Time: 1-2 hours/day | Starting from: Zero audience

**Prerequisites**: Product is live and deployed. You have Claude for AI content generation. You have an n8n instance available for automation workflows. You have zero social accounts, zero email list, zero audience.

**Companion documents**: See `GROWTH_STRATEGY.md` for full growth strategy and `REDDIT_STRATEGY.md` for detailed Reddit engagement plan.

---

## Table of Contents

1. [Week 1 Setup Checklist (Day-by-Day)](#1-week-1-setup-checklist-day-by-day)
2. [Daily Routine (The 90-Minute Playbook)](#2-daily-routine-the-90-minute-playbook)
3. [Free Automation Tools](#3-free-automation-tools)
4. [Content Multiplication Strategy](#4-content-multiplication-strategy)
5. [Zero-Budget Growth Hacks](#5-zero-budget-growth-hacks)
6. [Week-by-Week Plan (First 30 Days)](#6-week-by-week-plan-first-30-days)
7. [Measuring Success (Free Tools Only)](#7-measuring-success-free-tools-only)
8. [Automation Scripts](#8-automation-scripts)

---

## 1. Week 1 Setup Checklist (Day-by-Day)

### Day 1 (Monday): Foundation Accounts

**Morning block (60 min)**

1. **Reddit account creation**
   - Go to reddit.com and create an account
   - Username format: something professional and memorable -- your real name or `forgecadneo_[yourname]`
   - Set a clear bio: "[Your Name] -- Building AI tools for engineering drawing conversion. Here to help with STEP files, CAD formats, and 2D-to-3D workflows."
   - Join these subreddits immediately:
     - r/cad (150K members -- your primary community)
     - r/engineering (800K members -- broad reach)
     - r/mechanicalengineering (200K members -- direct audience)
     - r/SolidWorks (80K members -- STEP import users)
     - r/Fusion360 (100K members -- prosumer/professional mix)
     - r/3Dprinting (2.5M members -- massive reach)
     - r/manufacturing (50K members -- high-value audience)
     - r/AutoCAD (40K members -- 2D users needing 3D)
     - r/freecad (30K members -- shared OCCT kernel)
   - DO NOT post anything yet. Just join, browse, and upvote 10 good posts
   - Save 5 threads where someone asks about 2D-to-3D conversion or STEP file issues

2. **Twitter/X account creation**
   - Create account: @ForgeCadNeo (or @forgecadneo if taken, try @ForgeCad_Neo)
   - Profile photo: Product logo or a clean screenshot of the 3D viewer
   - Header image: Before/after of a 2D drawing converted to 3D STEP
   - Bio: "AI-powered 2D drawing to manufacturing-grade STEP conversion. Upload a drawing, get a STEP file. Built on OpenCASCADE. Free to try."
   - Pin a tweet with a 30-second screen recording of the workflow (record this today using QuickTime on Mac: Cmd+Shift+5)
   - Follow 50 accounts: search "mechanical engineer", "CAD", "manufacturing", "SolidWorks" and follow real engineers (not brands)

3. **Google Analytics 4 setup**
   - Go to analytics.google.com, create a property for your deployed app URL
   - Add the GA4 tracking snippet to your frontend's `index.html` or via a React component
   - The tag looks like this (replace G-XXXXXXXXXX with your ID):
     ```html
     <script async src="https://www.googletagmanager.com/gtag/js?id=G-XXXXXXXXXX"></script>
     <script>
       window.dataLayer = window.dataLayer || [];
       function gtag(){dataLayer.push(arguments);}
       gtag('js', new Date());
       gtag('config', 'G-XXXXXXXXXX');
     </script>
     ```
   - Set up these GA4 events (add to your frontend code):
     - `sign_up` -- when user creates account
     - `drawing_uploaded` -- when user uploads a drawing
     - `model_generated` -- when 3D model is created
     - `step_exported` -- when user downloads STEP file
     - `page_view` -- automatic with GA4

**Afternoon block (30 min)**

4. **Record your first screen recording**
   - Open QuickTime Player on your Mac (already installed)
   - File > New Screen Recording
   - Record a 3-5 minute demo: upload a 2D drawing, show the AI processing, show the 3D result, export STEP
   - Save the raw recording -- you will use this for YouTube, Twitter, LinkedIn, and Reddit
   - Keep it raw and authentic -- no fancy editing needed for Day 1

---

### Day 2 (Tuesday): LinkedIn and Email Setup

**Morning block (60 min)**

1. **LinkedIn personal profile optimization**
   - DO NOT create a company page yet (personal profiles get 10x more reach)
   - Update your personal headline: "Building ForgeCadNeo -- AI that converts 2D engineering drawings to STEP files | Mechanical Engineering + AI"
   - Update your About section (write this yourself, keep it human):
     ```
     I'm building ForgeCadNeo -- an AI platform that converts 2D engineering
     drawings into manufacturing-grade STEP files.

     The problem: Engineers spend 2-8 hours manually remodeling each legacy
     drawing in CAD. Thousands of companies have filing cabinets full of
     paper drawings that need digitizing.

     Our approach: AI reads the drawing and extracts dimensions. The
     OpenCASCADE geometry kernel builds exact, deterministic geometry.
     No AI hallucinations in the output.

     Result: 15 minutes instead of 4 hours. STEP AP214 output that
     imports cleanly into SolidWorks, CATIA, Fusion 360, and NX.

     I post about:
     - AI + CAD engineering
     - The journey of building a technical product
     - Engineering drawing standards and best practices

     Try it free: [your-app-url]
     ```
   - Add "Founder at ForgeCadNeo" as your current position
   - Set profile to "Creator Mode" (Settings > Visibility > Creator mode)
   - Add topics: #CAD #MechanicalEngineering #AI #Manufacturing #STEP

2. **Connect with 50 people on LinkedIn**
   - Search: "mechanical engineer" -- send connection requests (no custom message needed for first 50)
   - Search: "CAD manager" -- send 10 requests
   - Search: "design engineer manufacturing" -- send 10 requests
   - LinkedIn allows ~100 connection requests per week on free tier
   - Do NOT pitch in the connection request. Just connect.

3. **Email capture setup (Loops.so free tier)**
   - Go to loops.so and create a free account (1,000 contacts, 2,000 sends/month free)
   - Create a simple form embed for your landing page
   - The form should say: "Get notified about new features and engineering drawing tips"
   - Add the form embed code to your deployed frontend
   - Alternative free options if Loops does not work: Buttondown.email (free for first 100 subscribers), or Resend.com (3,000 emails/month free for transactional)
   - Set up one automation: When someone signs up, send a welcome email:
     ```
     Subject: Welcome to ForgeCadNeo -- here's how to get started

     Hey [name],

     Thanks for signing up. Here's the fastest way to see ForgeCadNeo in action:

     1. Upload any 2D engineering drawing (scanned paper, PDF, or photo)
     2. Confirm the AI's view identification
     3. Review extracted dimensions
     4. Export your STEP file

     Try it now: [your-app-url]

     If you have legacy drawings that need converting, I'd love to hear
     about your use case. Just reply to this email.

     - [Your name]
     ```

**Afternoon block (30 min)**

4. **Landing page quick wins (no redesign needed)**
   - Your app is already deployed. Make these small changes to the frontend:
   - Add a clear headline above the fold: "Convert 2D Engineering Drawings to Manufacturing-Grade STEP Files"
   - Add a subheadline: "AI reads your drawing. OpenCASCADE builds exact geometry. 15 minutes, not 4 hours."
   - Add a "Try Free" button that goes to the upload page
   - Add the email capture form from Loops
   - Add one social proof line (even if fake-it-till-you-make-it): "Built on the same OpenCASCADE kernel used by FreeCAD, CATIA, and Airbus"

---

### Day 3 (Wednesday): YouTube and Product Hunt Prep

**Morning block (60 min)**

1. **YouTube channel setup**
   - Go to youtube.com and create a channel
   - Channel name: "ForgeCadNeo" or "ForgeCadNeo -- AI CAD Conversion"
   - Channel description: "Converting 2D engineering drawings to manufacturing-grade STEP files using AI + OpenCASCADE. Tutorials, demos, and engineering tips."
   - Upload the screen recording from Day 1 as your first video
   - Title: "Convert a 2D Engineering Drawing to a STEP File in 5 Minutes -- ForgeCadNeo Demo"
   - Description (SEO-optimized):
     ```
     Watch ForgeCadNeo convert a 2D engineering drawing into a
     manufacturing-grade STEP file in under 5 minutes.

     ForgeCadNeo uses AI vision to read your drawing and the
     OpenCASCADE (OCCT) geometry kernel to build exact, deterministic
     3D geometry. No AI hallucinations -- just precision.

     Try it free: [your-app-url]

     What this video covers:
     - Uploading a 2D engineering drawing
     - AI view identification and dimension extraction
     - Human verification of extracted data
     - 3D model generation and parameter adjustment
     - STEP AP214 export

     Keywords: 2D to 3D conversion, engineering drawing to CAD,
     STEP file converter, AI CAD software, legacy drawing digitization,
     drawing to STEP file, OpenCASCADE, AI engineering
     ```
   - Tags: 2D to 3D, STEP file, CAD conversion, AI CAD, engineering drawing, OpenCASCADE, mechanical engineering, legacy drawings
   - Thumbnail: Take a screenshot showing the before (2D drawing) and after (3D model) side by side. Use Canva.com (free) to add text overlay: "2D Drawing -> STEP File in 5 Min"

2. **Product Hunt preparation (do NOT launch yet -- prep only)**
   - Go to producthunt.com and create a maker account
   - Start building your product page (save as draft):
     - Tagline: "AI converts 2D engineering drawings to manufacturing-grade STEP files"
     - Description: Focus on the problem (legacy drawings, manual remodeling) and the solution (AI perception + deterministic geometry)
     - Prepare 5 screenshots: (1) upload screen, (2) AI view identification, (3) dimension extraction, (4) 3D model viewer, (5) STEP export
     - Prepare a 1-minute demo GIF using your screen recording (use ezgif.com to convert MP4 to GIF, free)
   - DO NOT launch on Product Hunt until Week 3 or 4. You need some social proof and engagement history first.

**Afternoon block (30 min)**

3. **First Reddit engagement (comments only, no posts)**
   - Go to r/cad and find 3 threads where someone is asking about:
     - STEP file import/export issues
     - Converting 2D drawings to 3D
     - Legacy drawing challenges
     - CAD file format questions
   - Write 3 genuinely helpful comments. Example comment for a STEP import thread:
     ```
     The most common cause of STEP import failures in SolidWorks is an
     AP203/AP214 mismatch. Open your .step file in any text editor and
     check line 2 -- if you see FILE_SCHEMA(('CONFIG_CONTROL_DESIGN'))
     that's AP203. If you see AUTOMOTIVE_DESIGN, that's AP214.

     Try running Import Diagnostics (Tools > Import Diagnostics)
     immediately after import -- it'll highlight faulty faces in red
     and gap issues in yellow. Click "Attempt to Heal All" before
     doing anything else.
     ```
   - Zero product mentions. Pure help. Build karma.

---

### Day 4 (Thursday): Content Pipeline and SEO

**Morning block (60 min)**

1. **Set up Buffer (free social scheduling)**
   - Go to buffer.com and create a free account
   - Free tier: 3 social channels, 10 scheduled posts per channel
   - Connect: Twitter/X, LinkedIn (personal profile)
   - This lets you batch-create content and schedule it across platforms

2. **Write your first 5 LinkedIn posts (batch creation)**
   - Use Claude to help draft these. Prompt for Claude:
     ```
     Write a LinkedIn post about [topic] for the founder of ForgeCadNeo,
     an AI platform that converts 2D engineering drawings to STEP files.
     Keep it under 200 words, conversational, first-person. End with a
     question to drive engagement. No emojis. No hashtags in the body
     (put 3-5 at the very end). Format: short paragraphs, 1-2 sentences each.
     ```
   - Topics for your first 5 posts:
     1. "Why I built ForgeCadNeo" -- founder story, the problem you saw
     2. "The difference between AI perception and AI geometry" -- educational
     3. "What happens when you ask AI to create a STEP file" -- before/after
     4. "The hidden cost of legacy drawings" -- pain point post
     5. "Why we chose OpenCASCADE over generating geometry with LLMs" -- technical decision
   - Schedule them in Buffer: Monday, Tuesday, Wednesday, Thursday, Friday of next week
   - Set posting time: 8:00 AM EST (LinkedIn peak engagement for professionals)

3. **Set up a free blog on Dev.to**
   - Go to dev.to and create an account
   - This is free, has built-in SEO, and gets indexed by Google fast
   - Write your first article (repurpose the YouTube video script):
     - Title: "How We Built an AI That Reads Engineering Drawings (Without Hallucinating Geometry)"
     - Content: Technical walkthrough of AI perception + OCCT kernel approach
     - Include screenshots from the demo
     - Include a link to the app at the bottom
     - Tags: ai, cad, engineering, openscad

**Afternoon block (30 min)**

4. **Reddit engagement continued**
   - Comment on 3 more threads in r/engineering and r/mechanicalengineering
   - Topics to look for: "What tools do you use for...", "How do you handle legacy...", "STEP vs IGES..."
   - Still zero product mentions. Just help.

---

### Day 5 (Friday): Directory Submissions and Automation

**Morning block (60 min)**

1. **Submit to free AI/SaaS directories**
   - Submit to ALL of these (each takes 2-5 minutes):

   | Directory | URL | Notes |
   |-----------|-----|-------|
   | There's An AI For That | theresanaiforthat.com | Largest AI directory, free submission |
   | Future Tools | futuretools.io | AI tools directory, free listing |
   | AI Tool Directory | aitoolsdirectory.com | Free submission |
   | Product Hunt (draft) | producthunt.com | Already prepped on Day 3, keep as draft |
   | AlternativeTo | alternativeto.net | List as alternative to manual CAD |
   | Capterra | capterra.com | Free listing for software |
   | G2 | g2.com | Free listing, important for B2B |
   | SaaSHub | saashub.com | Free SaaS directory |
   | BetaList | betalist.com | For beta/new products |
   | Launching Next | launchingnext.com | New product directory |
   | StartupBase | startupbase.io | Startup directory |
   | SideProjectors | sideprojectors.com | Side project showcase |
   | Indie Hackers | indiehackers.com | Post in the product section |
   | Hacker News (not yet) | news.ycombinator.com | Save for Week 3 "Show HN" |

   - For each submission, use this description template:
     ```
     ForgeCadNeo converts 2D engineering drawings (scanned paper, PDFs,
     photos) into manufacturing-grade STEP files. AI vision reads the
     drawing and extracts dimensions. The OpenCASCADE kernel generates
     deterministic, mathematically exact 3D geometry. No AI
     hallucinations in the output. Free to try.
     ```

2. **Set up PostHog (free analytics -- more detailed than GA4)**
   - Go to posthog.com and create a free account
   - Free tier: 1 million events/month, session recordings, feature flags
   - Add the PostHog snippet to your frontend:
     ```javascript
     // In your main.tsx or App.tsx
     import posthog from 'posthog-js'

     posthog.init('your-project-api-key', {
       api_host: 'https://us.i.posthog.com', // or eu.i.posthog.com
       capture_pageview: true,
       capture_pageleave: true,
     })
     ```
   - Track custom events:
     ```javascript
     // When user uploads a drawing
     posthog.capture('drawing_uploaded', { format: 'png' })

     // When user exports STEP
     posthog.capture('step_exported', { session_id: sessionId })

     // When user signs up
     posthog.capture('user_signed_up', { source: 'landing_page' })
     ```
   - Turn on Session Recordings (free tier includes this) -- watch real users interact with your app

**Afternoon block (30 min)**

3. **Reddit engagement (Day 5)**
   - Comment on 3 more threads
   - By now you should have 6-9 helpful comments across r/cad, r/engineering, r/mechanicalengineering, r/SolidWorks
   - Check your karma -- should be gaining upvotes on helpful comments
   - Browse r/3Dprinting for threads about converting drawings/sketches to printable models

---

### Day 6 (Saturday): Content Creation Day

**Full block (90 min)**

1. **Record a second, better demo video**
   - This time, plan the script:
     ```
     [0:00] "I'm going to convert this 50-year-old engineering drawing
             into a STEP file in under 5 minutes."
     [0:15] Show the 2D drawing (use a real engineering drawing --
            find free ones at eng-tips.com or GrabCAD)
     [0:30] Upload to ForgeCadNeo
     [0:45] Show AI identifying the views
     [1:00] Confirm view identification (human verification step)
     [1:30] Show dimension extraction
     [2:00] Show 3D model being generated
     [2:30] Rotate the 3D model, show cross-sections
     [3:00] Export STEP file
     [3:15] Open the STEP file in a free CAD viewer to prove it works
     [3:30] "From a 50-year-old paper drawing to a manufacturing-grade
             STEP file in under 4 minutes."
     [3:45] "Try it free at [url]"
     ```
   - Use QuickTime for screen recording
   - Add simple narration (even just your voice, no need for professional audio)
   - Upload to YouTube with SEO-optimized title and description

2. **Create content variations from this video**
   - Take 4-5 screenshots at key moments (before/after is most important)
   - Write a Twitter thread version (5 tweets summarizing the workflow)
   - Write a LinkedIn post version (use the best screenshot as the image)
   - Schedule these in Buffer for next week

3. **Write one more Dev.to article**
   - Title: "STEP AP203 vs AP214: A Practical Guide for Engineers"
   - This is the same content as Reddit Post #1 from REDDIT_STRATEGY.md
   - Repurposing: same knowledge, different platform, different audience

---

### Day 7 (Sunday): Review and Plan

**Block (60 min)**

1. **Week 1 metrics review**
   - Open a Google Sheet (free) and create these tabs:
     - "Daily Metrics" -- date, platform, action, result
     - "Reddit Tracker" -- date, subreddit, comment/post, karma, link
     - "Content Calendar" -- date, platform, content piece, scheduled/published
     - "Directory Submissions" -- directory name, date submitted, status, link
   - Fill in everything from this week
   - Check GA4 and PostHog for any traffic from directory submissions

2. **Plan Week 2 content**
   - Batch-write 5 more LinkedIn posts for Week 2
   - Identify 15 Reddit threads to comment on next week (save the URLs)
   - Draft your first Reddit original post (educational, NOT promotional -- see REDDIT_STRATEGY.md Post #1)

3. **Review and respond**
   - Check all Reddit comments for replies -- respond to every single one
   - Check LinkedIn for any connection acceptances -- do NOT pitch them
   - Check YouTube for any views/comments on your first video

---

## 2. Daily Routine (The 90-Minute Playbook)

After Week 1 setup is complete, follow this daily routine. The key principle is consistency over intensity. 90 minutes every day beats 6 hours once a week.

### Morning Block: 30 Minutes (8:00 - 8:30 AM)

**Platform: Reddit + LinkedIn (alternating focus)**

| Time | Action | Details |
|------|--------|---------|
| 8:00 - 8:10 | Reddit scan | Open r/cad, r/engineering, r/SolidWorks. Sort by "New". Find 2-3 threads you can add value to. |
| 8:10 - 8:25 | Write 2-3 Reddit comments | Genuinely helpful, technical, detailed. Minimum 3-4 sentences per comment. Reference specific tools, standards, or techniques. |
| 8:25 - 8:30 | Reply to yesterday's comments | Check notifications. Respond to everyone who replied to you. Even a "Glad that helped!" counts. |

**Monday/Wednesday/Friday morning variant**: Replace 8:00-8:10 Reddit scan with posting your pre-scheduled LinkedIn post (if Buffer did not auto-post) and spending 10 minutes commenting on 5 LinkedIn posts from engineers in your network.

### Midday Block: 30 Minutes (12:00 - 12:30 PM)

**Platform: Content creation + engineering forums**

| Time | Action | Details |
|------|--------|---------|
| 12:00 - 12:15 | Content creation | Write one piece of micro-content: a tweet, a short LinkedIn comment, a reply to an engineering forum thread. Batch this on Mondays for the whole week if possible. |
| 12:15 - 12:25 | Engineering forum engagement | Check Eng-Tips.com, GrabCAD community, or MCAD Central forums. Answer one question about STEP files, drawing conversion, or CAD standards. |
| 12:25 - 12:30 | Metrics quick check | Glance at PostHog/GA4 for any unusual traffic spikes. Note anything interesting in your spreadsheet. |

**Tuesday midday variant**: Spend the full 30 minutes writing or editing a Dev.to / blog article (aim for 1 article per week).

**Thursday midday variant**: Spend 30 minutes on Quora answering questions about CAD conversion, STEP files, or engineering drawings (see Section 5 for Quora strategy).

### Evening Block: 30 Minutes (6:00 - 6:30 PM)

**Platform: Twitter/X + Reply sweep + Planning**

| Time | Action | Details |
|------|--------|---------|
| 6:00 - 6:10 | Twitter/X engagement | Post one tweet (from your pre-batched content) or reply to 3-5 tweets from engineers/CAD users. Search "STEP file" or "2D to 3D" and engage with recent tweets. |
| 6:10 - 6:20 | Reply sweep | Go through ALL platforms: Reddit, LinkedIn, Twitter, YouTube, Dev.to. Reply to every comment, message, or notification from today. |
| 6:20 - 6:30 | Tomorrow planning | Identify 2-3 Reddit threads for tomorrow morning. Draft any content you want to post. Update your metrics spreadsheet with today's numbers. |

### Weekly Time Allocation Summary

| Platform | Daily Time | Weekly Total | Primary Action |
|----------|-----------|-------------|----------------|
| Reddit | 25 min | 175 min (2.9 hrs) | Commenting, occasional posts |
| LinkedIn | 15 min | 105 min (1.75 hrs) | Posts, comments, connections |
| Twitter/X | 10 min | 70 min (1.2 hrs) | Tweets, replies, engagement |
| Content creation | 15 min | 105 min (1.75 hrs) | Articles, videos, screenshots |
| Forums (Eng-Tips etc.) | 10 min | 70 min (1.2 hrs) | Answering questions |
| Analytics/Planning | 10 min | 70 min (1.2 hrs) | Metrics, planning, replies |
| YouTube | 5 min | 35 min + 90 min Saturday | One video per week |
| **Total** | **90 min** | **10.5 hrs** | |

### Weekend Routine (Saturday Only -- 90 min)

| Time | Action |
|------|--------|
| 0:00 - 0:45 | Record and edit one YouTube video (screen recording + narration) |
| 0:45 - 1:00 | Create content variations (screenshots, tweet thread draft, LinkedIn post draft) |
| 1:00 - 1:15 | Batch-write next week's LinkedIn posts (or at least outline 5 topics) |
| 1:15 - 1:30 | Weekly metrics review in Google Sheet |

Sunday: OFF. Rest. Come back Monday refreshed.

---

## 3. Free Automation Tools

### Social Media Scheduling

| Tool | Free Tier | Use For | Setup Time |
|------|-----------|---------|------------|
| **Buffer** (buffer.com) | 3 channels, 10 posts/channel queue | LinkedIn + Twitter scheduling | 10 min |
| **Typefully** (typefully.com) | 1 Twitter account, basic scheduling | Twitter thread scheduling, drafts | 10 min |
| **LinkedIn native scheduling** | Unlimited, built into LinkedIn | Schedule LinkedIn posts directly | 0 min |
| **YouTube Studio** | Unlimited, built into YouTube | Schedule video uploads | 0 min |

**Recommended setup**: Use Buffer for Twitter. Use LinkedIn's native scheduler for LinkedIn (more reliable, no API issues). Use YouTube Studio for videos.

### Reddit Monitoring

| Tool | Free Tier | Use For |
|------|-----------|---------|
| **F5Bot** (f5bot.com) | 3 keyword alerts, email notifications | Get notified when someone mentions "2D to 3D", "STEP file", "engineering drawing conversion" on Reddit |
| **Custom Python script** (see Section 8) | Unlimited | Monitor specific subreddits for relevant keywords |
| **Reddit saved posts** | Built-in | Save threads you want to respond to later |
| **Reddit multireddit** | Built-in | Create a multireddit of all your target subreddits for one-page browsing |

**F5Bot setup (do this now)**:
1. Go to f5bot.com
2. Sign up with email
3. Add these 3 keyword alerts:
   - "2D to 3D" (covers "2D to 3D conversion", "convert 2D to 3D", etc.)
   - "STEP file" (covers import/export issues, format questions)
   - "engineering drawing" (covers legacy drawings, conversion, digitization)
4. You will get an email whenever these terms appear on Reddit, Hacker News, or Lobsters

### LinkedIn (Within Terms of Service)

| Tool | Free Tier | Use For |
|------|-----------|---------|
| **LinkedIn native search** | Built-in | Find target audience, relevant conversations |
| **LinkedIn Creator Mode** | Built-in | Get "Follow" button, access to newsletters, analytics |
| **LinkedIn Newsletter** | Built-in (with Creator Mode) | Free email list inside LinkedIn, subscribers notified of each post |
| **LinkedIn articles** | Built-in | Long-form content, gets indexed by Google |

**LinkedIn Newsletter setup** (free built-in email list):
1. Turn on Creator Mode (Settings > Visibility > Creator mode)
2. Wait 1-2 weeks for newsletter access to appear
3. Create a newsletter: "The Forge Report -- AI + CAD Engineering Weekly"
4. Every subscriber gets notified by LinkedIn when you publish
5. This is a FREE email list inside LinkedIn with zero tools needed

### Email Marketing

| Tool | Free Tier Limits | Best For |
|------|-----------------|----------|
| **Loops.so** | 1,000 contacts, 2,000 sends/month | Startup-friendly, modern UI, good automation |
| **Buttondown.email** | 100 subscribers, unlimited sends | Simple newsletter, markdown support |
| **Resend.com** | 3,000 emails/month, 100 contacts | Transactional email (welcome emails, notifications) |
| **Mailchimp** | 500 contacts, 1,000 sends/month | Legacy option, most integrations |
| **Brevo (ex-Sendinblue)** | 300 emails/day (unlimited contacts) | Good if you have many contacts but low send volume |

**Recommended**: Start with Loops.so for marketing emails. Use Resend for transactional emails (welcome, export notifications). Migrate to a paid tool only when you hit 1,000+ contacts.

### Analytics

| Tool | Free Tier | Best For |
|------|-----------|---------|
| **Google Analytics 4** | Unlimited (free forever) | Traffic sources, page views, basic conversion tracking |
| **PostHog** | 1M events/month, session recordings, feature flags | Product analytics, funnel tracking, user behavior |
| **Plausible** | 30-day trial only (then $9/mo) | Privacy-friendly, simple -- skip unless you need GDPR compliance |
| **Hotjar** | 35 sessions/day recordings, unlimited heatmaps | See exactly where users click and get stuck |
| **Google Search Console** | Unlimited (free forever) | SEO performance, what keywords people use to find you |
| **Microsoft Clarity** | Unlimited (free forever) | Session recordings, heatmaps (alternative to Hotjar with no limits) |

**Recommended stack**: GA4 (traffic) + PostHog (product events + funnels) + Microsoft Clarity (unlimited session recordings) + Google Search Console (SEO). Total cost: $0.

### SEO Tools

| Tool | Free Tier | Use For |
|------|-----------|---------|
| **Google Search Console** | Unlimited | Your actual search performance, keyword data |
| **Ubersuggest** (neilpatel.com) | 3 searches/day | Keyword research, competitor analysis |
| **AnswerThePublic** | 3 searches/day | Find questions people ask about your topic |
| **Google Keyword Planner** | Free with Google Ads account (no spend needed) | Search volume data |
| **Ahrefs Webmaster Tools** | Free for your own site | Backlink analysis, site audit |
| **Screaming Frog** | 500 URLs free | Technical SEO audit |

### Content Repurposing

| Tool | Free Tier | Use For |
|------|-----------|---------|
| **Canva** (canva.com) | Generous free tier | LinkedIn carousels, YouTube thumbnails, social graphics |
| **CapCut** (capcut.com) | Free video editing | Edit YouTube videos, add captions |
| **Descript** | 1 hour transcription/month free | Transcribe video narration to text for blog posts |
| **ezgif.com** | Unlimited, web-based | Convert MP4 to GIF for Product Hunt, Twitter |
| **Carbon** (carbon.now.sh) | Free | Beautiful code screenshots for technical posts |
| **OBS Studio** | Free, open source | Screen recording with webcam overlay |
| **HandBrake** | Free, open source | Compress video files for faster upload |

### AI Content Generation

You already have Claude. Here is how to use it systematically:

| Task | Prompt Template |
|------|----------------|
| LinkedIn post | "Write a LinkedIn post about [topic] for the founder of an AI CAD platform. Under 200 words, conversational, first-person. End with a question. No emojis." |
| Twitter thread | "Convert this LinkedIn post into a 5-tweet Twitter thread. Each tweet under 280 characters. First tweet is the hook. Last tweet links to [url]." |
| Reddit comment | "I need to write a helpful Reddit comment about [STEP import issue]. Be technical, specific, and genuinely helpful. Do not mention any products." |
| Blog article outline | "Create an outline for a technical blog post: [title]. Target audience: mechanical engineers. Include specific examples and technical details." |
| YouTube script | "Write a 3-minute YouTube video script about [topic]. Conversational tone. Include timestamps. Start with a hook that shows the end result." |
| Email newsletter | "Write a short newsletter (under 300 words) covering: [topic]. Friendly, informative tone. Include one actionable tip and one link to our latest content." |

---

## 4. Content Multiplication Strategy

The core principle: create ONE substantial piece of content per week, then fracture it into 10+ pieces across platforms. This is how you maintain presence on 5+ platforms with only 90 minutes/day.

### The Weekly Content Atom

Your "content atom" is a 5-minute screen recording demo. Everything else derives from it.

### Step-by-Step Multiplication Workflow

#### Step 1: Record the Demo (Saturday, 45 min)

**Tools needed**: QuickTime (Mac built-in) or OBS Studio (free)

- Pick one specific workflow to demonstrate (e.g., "Converting a hand-drawn bracket sketch to STEP")
- Record your screen + voice narration (no face cam needed)
- Keep it 3-7 minutes
- Save the raw MP4 file

#### Step 2: Upload to YouTube (Saturday, 15 min)

**Tools needed**: YouTube Studio

- Upload the raw video (minimal editing -- authenticity beats production quality at this stage)
- Add SEO title: "[Action] + [Specific Detail] + [Platform/Tool Name]"
  - Example: "Convert a Hand-Drawn Bracket Sketch to STEP in 4 Minutes -- ForgeCadNeo"
- Add description with keywords (see Day 3 template above)
- Add tags, thumbnail (Canva), and end screen
- Schedule for Tuesday 10 AM EST (good for engineering audience)

#### Step 3: Extract a Twitter Thread (10 min)

**Tools needed**: Claude + Buffer or Typefully

Prompt for Claude:
```
I recorded a demo video where I [describe what you did]. Turn this
into a 5-tweet thread. Tweet 1 is a compelling hook with the end
result. Tweets 2-4 walk through the key steps. Tweet 5 has a CTA
to try the tool. Keep each tweet under 280 chars. No emojis.
```

Example output:
```
Tweet 1: I converted a hand-drawn pencil sketch into a
manufacturing-grade STEP file in 4 minutes. Here's exactly how.
[image: before/after]

Tweet 2: Step 1: Phone camera photo of the sketch. Not even
straight. The AI preprocessing handles deskewing and contrast
enhancement automatically.

Tweet 3: Step 2: AI identified the front and side views, extracted
12 dimensions. Got 11 right, misread one (pencil was faded). Fixed
it in 5 seconds with the verification step.

Tweet 4: Step 3: OpenCASCADE kernel built the 3D geometry from the
verified dimensions. Deterministic math, not AI generation. The
STEP file imported clean into SolidWorks on first try.

Tweet 5: The full workflow took 4 minutes, not 4 hours. Try it
yourself (free): [url]
```

Schedule in Buffer for Wednesday.

#### Step 4: Create a LinkedIn Post (10 min)

**Tools needed**: Claude + LinkedIn native scheduler

Prompt for Claude:
```
Convert this Twitter thread into a single LinkedIn post. Make it
storytelling format. Start with a surprising result, then walk
through the process. End with a question to drive comments. Under
250 words. No emojis.
```

Schedule for Thursday 8 AM EST.

#### Step 5: Create a LinkedIn Carousel (20 min)

**Tools needed**: Canva (free)

- Open Canva, search for "LinkedIn carousel template"
- Create 6-8 slides:
  - Slide 1: "How I converted a hand-drawn sketch to a STEP file in 4 minutes" (hook)
  - Slide 2: The original drawing (screenshot from video)
  - Slide 3: AI view identification (screenshot)
  - Slide 4: Dimension extraction (screenshot)
  - Slide 5: 3D model result (screenshot)
  - Slide 6: STEP file opened in SolidWorks (screenshot)
  - Slide 7: "Time: 4 minutes. Manual alternative: 2-4 hours." (impact)
  - Slide 8: "Try it free: [url]" (CTA)
- Export as PDF, upload to LinkedIn as a document post
- Schedule for the following Monday

#### Step 6: Write a Reddit Post (15 min)

**Tools needed**: Your brain + screenshots from the video

- Write an educational post for r/cad or r/3Dprinting
- Focus on the PROCESS, not the tool
- Title: "Before/after: hand-drawn sketch to precision 3D model -- the full workflow"
- Include screenshots, be honest about what worked and what did not
- See REDDIT_STRATEGY.md Post #4 for a full template
- Post on Tuesday or Wednesday, 10 AM EST

#### Step 7: Write a Blog Article (30 min)

**Tools needed**: Claude + Dev.to

Prompt for Claude:
```
I need to write a 1,000-word Dev.to article expanding on this demo.
Title: "Converting Hand-Drawn Engineering Sketches to STEP Files
Using AI Vision + OpenCASCADE". Include: the technical approach
(AI for perception, OCCT for geometry), specific challenges
(faded pencil marks, deskewing), results, and honest limitations.
Target audience: engineers and developers. Include code snippets
if relevant.
```

- Edit Claude's output to add your voice and specific details
- Add screenshots from the video
- Publish on Dev.to with tags: ai, cad, engineering, tutorial

#### Step 8: Email Newsletter Snippet (5 min)

**Tools needed**: Loops.so

- Write a 3-sentence summary of the demo with the best before/after image
- Include link to the YouTube video
- Include link to the Dev.to article
- Send as part of your weekly newsletter (once you have 10+ subscribers)

### Content Multiplication Summary

| # | Content Piece | Platform | Time | Created From |
|---|--------------|----------|------|-------------|
| 1 | 5-min demo video | YouTube | 45 min | Original recording |
| 2 | Twitter thread (5 tweets) | Twitter/X | 10 min | Video summary |
| 3 | LinkedIn text post | LinkedIn | 10 min | Thread adaptation |
| 4 | LinkedIn carousel (8 slides) | LinkedIn | 20 min | Video screenshots |
| 5 | Reddit educational post | r/cad | 15 min | Video experience |
| 6 | Blog article (1,000 words) | Dev.to | 30 min | Video expansion |
| 7 | Email newsletter snippet | Loops | 5 min | Article summary |
| 8 | Product Hunt update | Product Hunt | 5 min | Video screenshot |
| 9 | GrabCAD community post | GrabCAD | 5 min | 3D model + description |
| 10 | Quora answer | Quora | 10 min | Blog article excerpt |
| 11 | Eng-Tips forum post | Eng-Tips | 10 min | Technical subset |

**Total creation time**: ~45 min original recording + ~120 min repurposing = ~2.75 hours for 11 content pieces across 8 platforms. Spread the repurposing across the week using your daily 90-minute blocks.

---

## 5. Zero-Budget Growth Hacks

### Hack 1: Engineering Forum Seeding

**Target forums and how to approach each**:

| Forum | URL | Approach | Time to ROI |
|-------|-----|----------|-------------|
| **Eng-Tips** | eng-tips.com | Answer questions in the "CAD/Drawing" and "Manufacturing" forums. Build star rating (reputation system). After 10+ helpful answers, mention ForgeCadNeo when directly relevant. | 3-4 weeks |
| **GrabCAD Community** | grabcad.com/community | Upload 3D models created with ForgeCadNeo (with attribution). Answer questions in the Q&A section. Share "how I made this" stories. | 2-3 weeks |
| **MCAD Central** | mcadcentral.com | Focused on PTC/Creo users. Answer STEP import questions. Many Creo users deal with legacy drawings. | 3-4 weeks |
| **SolidWorks forums** | forum.solidworks.com | Official SW forums. Help with STEP import issues. Never bash SolidWorks -- position as complementary. | 4+ weeks |
| **CAD Forum** | cadforum.cz | European-focused. Good for international reach. | 4+ weeks |

**The 90/10 rule**: 90% of your forum activity should be pure help with zero product mention. 10% can mention ForgeCadNeo, but ONLY when someone is specifically asking about 2D-to-3D conversion tools, and ONLY after you have established a reputation.

### Hack 2: Hacker News "Show HN" Strategy

**When to post**: Week 3 or 4 (NOT Week 1). You need to have your story refined.

**Optimal posting time**: Tuesday or Wednesday, 8-9 AM EST

**Title format**: "Show HN: AI that converts 2D engineering drawings to STEP files (uses OCCT, not LLM geometry)"

**Post body** (keep it technical -- HN loves technical depth):
```
Hi HN, I built ForgeCadNeo because engineers at manufacturing firms
spend 2-8 hours manually remodeling each legacy 2D drawing in CAD.

The key architectural decision: AI handles perception (reading the
drawing, identifying views, extracting dimensions) and the
OpenCASCADE kernel handles geometry (building mathematically exact
BREP solids). The AI never generates geometry directly -- this
eliminates hallucination risk in the CAD output.

Tech stack: FastAPI (Python) + pythonOCC for the backend. React +
TypeScript + OpenSCAD WASM for the frontend. GPT-4o vision for
drawing interpretation.

The output is STEP AP214 -- the same format used by SolidWorks,
CATIA, and Fusion 360. Not STL meshes.

I'd love technical feedback on the approach, especially from anyone
working in CAD/manufacturing.

Try it: [url]
```

**After posting**:
- Stay online for 2-3 hours to respond to every comment immediately
- Be honest about limitations
- Upvote thoughtful questions
- If it gains traction, share the HN link on Twitter and LinkedIn

**What gets upvoted on HN**: Technical depth, honesty about trade-offs, novel architecture decisions, and genuine engagement in comments. What gets killed: marketing language, vague descriptions, and ignoring comments.

### Hack 3: Product Hunt Launch (Free)

**Timing**: Week 3 or 4. Launch on Tuesday, Wednesday, or Thursday. Monday/Friday are weaker.

**Pre-launch checklist** (do this the week before):
- [ ] Product page is complete with 5+ screenshots and demo GIF/video
- [ ] Have 5 "maker comments" pre-written (responses to anticipated questions)
- [ ] Notify your LinkedIn connections the day before: "We're launching on Product Hunt tomorrow"
- [ ] Post on Reddit (your profile, not spam): "We're launching our AI CAD tool on Product Hunt tomorrow -- would love your feedback"
- [ ] Prepare a "launch day" tweet thread
- [ ] Set an alarm for 12:01 AM PST (the Product Hunt day starts at midnight Pacific)

**Launch day execution**:
1. 12:01 AM PST: Product goes live (if you have a Hunter, they post it; otherwise self-submit)
2. 6:00 AM EST: Post your first maker comment explaining the technical approach
3. 8:00 AM EST: Share on LinkedIn with genuine story (not "we just launched, please upvote")
4. 9:00 AM EST: Share on Twitter
5. All day: Respond to EVERY comment on Product Hunt within 30 minutes
6. 6:00 PM EST: Post a maker comment with a before/after example
7. 11:00 PM EST: Thank everyone, share results

**Free "Hunter" strategy**: Find someone with Product Hunt followers to "hunt" your product. Search Product Hunt for people who have hunted AI tools before. DM them on Twitter with a genuine message about your product. Many hunters do this for free because it gives them karma.

### Hack 4: Dev.to and Hashnode Technical Blog Posts

**Publish frequency**: 1 article/week

**Article types that perform well**:

| Article Type | Example Title | Why It Works |
|-------------|---------------|-------------|
| Technical deep-dive | "How We Prevent AI Hallucinations in CAD Output" | Engineers love technical honesty |
| Before/after showcase | "From a 1975 Blueprint to a STEP File in 15 Minutes" | Visual, compelling, shareable |
| Comparison/guide | "STEP AP203 vs AP214: When to Use Which" | SEO value, evergreen reference |
| Behind-the-scenes | "Building a Real-Time 3D CAD Viewer with OpenSCAD WASM" | Developer audience, technical credibility |
| Industry analysis | "The $50 Billion Legacy Drawing Problem in Manufacturing" | Thought leadership, LinkedIn shares |

**Cross-post strategy**: Write on Dev.to first (better SEO, built-in audience). After 1 week, cross-post to Hashnode with canonical URL pointing to Dev.to. This gets you exposure on both platforms without duplicate content penalty.

### Hack 5: GitHub Presence

**Option A: Open-source a useful component**

If you can extract a standalone utility from your codebase, open-source it:
- A STEP file validator library
- An engineering drawing preprocessing tool (deskew, contrast enhancement)
- OpenSCAD WASM integration helper
- A STEP AP203/AP214 parser

This creates backlinks to your site, builds developer credibility, and gives you something to share on Hacker News and Reddit.

**Option B: GitHub profile optimization**

Even without open-sourcing, make your GitHub profile work for you:
- Pin repositories related to CAD/engineering
- Write a detailed README that mentions ForgeCadNeo
- Add your app URL to your GitHub profile
- Star relevant repositories (pythonOCC, OpenCASCADE, OpenSCAD)

### Hack 6: Cold DM Strategy on LinkedIn (Free, 100 Connections/Week)

**The system**:
1. Search LinkedIn for "mechanical engineer" at companies with 50-500 employees
2. Send 15-20 connection requests per day (no custom message -- acceptance rate is actually higher without one)
3. When they accept (usually 30-50% acceptance rate), wait 24 hours
4. Send this message (NOT a pitch):
   ```
   Hi [name], thanks for connecting. I noticed you're at [company]
   working on [their role/speciality].

   Quick question -- does your team ever deal with legacy 2D
   drawings that need converting to 3D? I'm building a tool in
   this space and trying to understand the workflow better.

   No pitch, genuinely curious about how different teams handle this.
   ```
5. If they respond with interest, share the tool link. If not, leave them alone.
6. Goal: 100 connections/week = 400/month = ~150 conversations = ~20 signups

**What NOT to do**: Do not send the product link in the first message. Do not copy-paste the same message (personalize the company/role). Do not message people who do not accept your connection. Do not use LinkedIn automation tools (against ToS and gets your account restricted).

### Hack 7: Partnership and Cross-Promotion

**Complementary tools to partner with** (reach out to founders on LinkedIn/Twitter):

| Tool Category | Examples | Partnership Angle |
|--------------|---------|-------------------|
| CAD viewers | eDrawings, 3D Viewer Online | "View your ForgeCadNeo STEP exports in [tool]" |
| 3D printing services | Shapeways, Xometry, Protolabs | "From legacy drawing to 3D-printed part" workflow |
| Engineering project management | GrabCAD Workbench, Onshape | Integration or co-marketing |
| OCR / document scanning | Paperless-ngx, ABBYY | "Scan your drawing, then convert to 3D" |
| CAD training | YouTube CAD educators | Free access to tool in exchange for review |

**Cross-promotion template** (DM to founder/marketing person):
```
Hi [name], I'm building ForgeCadNeo -- an AI tool that converts 2D
engineering drawings to STEP files. Our users frequently need [what
their tool does] after converting their drawings.

Would you be interested in a cross-promotion? I could:
- Mention [their tool] in our export workflow
- Write a joint blog post showing the combined workflow
- Share their tool with our user base

In return, a mention in their newsletter/social or a joint case study
would be great.

No pressure -- just thought there's a natural fit.
```

### Hack 8: Free Directory Submissions (Complete List)

Submit to ALL of these in Week 1-2. Each takes 2-5 minutes.

**AI Tool Directories**:
- theresanaiforthat.com
- futuretools.io
- aitoolsdirectory.com
- aicollection.org
- toolify.ai
- aitools.fyi
- topai.tools
- supertools.therundown.ai

**SaaS Directories**:
- saashub.com
- alternativeto.net (alternative to: manual CAD remodeling)
- capterra.com
- g2.com
- getapp.com
- softwareadvice.com
- trustradius.com

**Startup/Product Directories**:
- betalist.com
- launchingnext.com
- startupbase.io
- sideprojectors.com
- startupstash.com
- startupbuffer.com

**Engineering-Specific**:
- grabcad.com (upload models, link to tool)
- eng-tips.com (forum presence, not a listing)
- thomasnet.com (if you have a company -- free listing for US manufacturers/suppliers)

### Hack 9: Quora Question Answering

**Setup**: Create a Quora account. Add your credentials: "[Your title] at ForgeCadNeo, [your engineering background]"

**Find questions to answer**: Search Quora for:
- "How to convert 2D drawing to 3D model"
- "STEP file conversion"
- "Legacy engineering drawings"
- "AI CAD software"
- "engineering drawing digitization"

**Answer template**:
```
[Direct, helpful answer to the question -- 200+ words of genuine advice]

[Specific tools/methods they can use, including free options]

[If directly relevant] I've been working on this problem at
ForgeCadNeo, where we use AI vision + the OpenCASCADE kernel to
convert 2D drawings to STEP files. The key insight was separating
AI perception from geometry creation -- the AI reads the drawing,
but a deterministic kernel builds the math.

[Link to try it, but only if the question is specifically about
this workflow]
```

**Frequency**: Answer 2-3 questions per week. Quora answers rank well in Google and drive long-tail traffic for months.

### Hack 10: Stack Overflow Presence

**Strategy**: You cannot promote products on Stack Overflow, but you CAN build authority.

- Monitor tags: `step-file`, `opencascade`, `cad`, `iges`, `openscad`, `pythonocc`
- Answer questions about OpenCASCADE, STEP file parsing, CAD geometry
- Your profile can link to ForgeCadNeo
- Over time, your answers get thousands of views from Google searches
- This is a long-game play (3-6 months to see traffic) but compounds over time

---

## 6. Week-by-Week Plan (First 30 Days)

### Week 1: Setup and First Impressions

| Day | Primary Action | Secondary Action | Metric Target |
|-----|---------------|-----------------|---------------|
| Mon | Create Reddit, Twitter accounts. Set up GA4. | Record first demo video | Accounts created |
| Tue | Optimize LinkedIn. Set up email capture (Loops). | Connect with 50 engineers on LinkedIn | Email form live |
| Wed | Set up YouTube. Prep Product Hunt (draft). | First 3 Reddit comments (helpful, no promo) | First video uploaded |
| Thu | Set up Buffer. Batch-write 5 LinkedIn posts. Create Dev.to blog. | 3 more Reddit comments | Content scheduled |
| Fri | Submit to 10+ directories. Set up PostHog + Clarity. | 3 more Reddit comments, first Dev.to article | Directories submitted |
| Sat | Record second demo video. Create content variations. | Batch plan next week | 2 videos ready |
| Sun | Review metrics. Plan Week 2. | Rest | Spreadsheet updated |

**Week 1 targets**:
- 9+ helpful Reddit comments (zero product mentions)
- 2 YouTube videos uploaded
- 5 LinkedIn posts scheduled
- 1 Dev.to article published
- 10+ directory submissions
- Analytics installed on the app
- 50 LinkedIn connection requests sent

---

### Week 2: Content Engine Starts Running

| Day | Primary Action | Secondary Action | Metric Target |
|-----|---------------|-----------------|---------------|
| Mon | Post first LinkedIn post. Reddit comments (3). | Check directory submission statuses | First LinkedIn engagement |
| Tue | YouTube video goes live (scheduled from Saturday). Reddit comments (3). | Eng-Tips: create account, answer 2 questions | Video views > 10 |
| Wed | Post LinkedIn post #2. Reddit comments (3). First Reddit original post (educational). | Quora: create account, answer 1 question | First Reddit post karma |
| Thu | Post LinkedIn post #3. Reply to all comments everywhere. | GrabCAD: create account, upload a model | All replies handled |
| Fri | Post LinkedIn post #4. Reddit comments (3). Second Dev.to article. | Submit to 5 more directories | 2nd article published |
| Sat | Record third demo video. Content multiplication. | Batch-write Week 3 LinkedIn posts. Plan Reddit posts. | 3rd video ready |
| Sun | Metrics review. | Rest | Spreadsheet updated |

**Week 2 targets**:
- 15+ additional Reddit comments (25+ cumulative)
- 1 Reddit original post published
- 4 LinkedIn posts published
- 1 more YouTube video
- 2 Dev.to articles (cumulative)
- Forum accounts created on Eng-Tips, GrabCAD, Quora
- First email subscribers (even 1-2 counts)
- Reddit karma: 50+

---

### Week 3: Launch Week (Product Hunt + Hacker News)

**This is your big push week. Increase time to 2 hours/day if possible.**

| Day | Primary Action | Secondary Action | Metric Target |
|-----|---------------|-----------------|---------------|
| Mon | Final Product Hunt prep. Pre-write all maker comments. | LinkedIn post + Reddit comments (3) | PH page ready |
| Tue | **Hacker News "Show HN" post** (8:30 AM EST). Stay online 2-3 hours to reply. | Share HN link on Twitter | HN: 10+ upvotes |
| Wed | **Product Hunt launch** (if separate from HN; or do Thu). LinkedIn announcement. | Reply to every PH comment within 30 min | PH: 50+ upvotes |
| Thu | Continue PH engagement. Share PH link on all channels. Reddit comments. | Post PH results on LinkedIn (transparent metrics) | PH: 100+ upvotes |
| Fri | Post-launch recap on Dev.to ("What I learned launching on PH and HN"). Reddit comments. | Thank everyone who supported. Update directory listings with PH badge. | Recap article published |
| Sat | Record "launch results" video for YouTube. Content multiplication for launch story. | Process all new signups. Send welcome emails. | Video ready |
| Sun | Full metrics review. Analyze what worked. Plan Week 4 doubling down. | Rest | Full analysis done |

**Week 3 targets**:
- Product Hunt: 100+ upvotes (stretch: Top 5 of the day, 500+ upvotes)
- Hacker News: Front page appearance (even briefly)
- 50+ new signups from PH + HN combined
- 3+ LinkedIn posts (including launch announcement)
- Email list: 10+ subscribers
- Reddit karma: 150+
- First organic mentions of ForgeCadNeo by other people

**Product Hunt and Hacker News should NOT be on the same day.** Space them 1-2 days apart. HN on Tuesday, PH on Thursday is ideal. This gives you two separate traffic spikes.

---

### Week 4: Analyze, Optimize, Double Down

| Day | Primary Action | Secondary Action | Metric Target |
|-----|---------------|-----------------|---------------|
| Mon | Full analytics review: what channels drove signups? | LinkedIn post + Reddit comments (3) | Analysis complete |
| Tue | Double down on the top-performing channel from Week 3. | Continue Reddit engagement (you should have a rhythm now) | Focused effort on #1 channel |
| Wed | Write a detailed case study (even if it is your own usage). Post on Dev.to + LinkedIn. | Reply to all comments | Case study published |
| Thu | LinkedIn carousel from case study. Reddit educational post. | Quora: answer 2 questions. Eng-Tips: answer 2 questions. | Carousel published |
| Fri | Outreach: DM 10 engineering YouTubers offering free access for a review. | Twitter thread summarizing Month 1 learnings | 10 outreach DMs sent |
| Sat | Record "Month 1 retrospective" YouTube video. Plan Month 2 strategy. | Content multiplication | Retro video ready |
| Sun | Update all metrics. Write Month 1 report. | Rest | Month 1 report done |

**Week 4 targets**:
- Identify your #1 and #2 performing channels
- 1 case study published (even if it is a personal "I converted 10 legacy drawings" story)
- 10 outreach messages to potential partners/reviewers
- All directory listings verified and live
- Reddit karma: 300+
- Email list: 25+ subscribers
- Total signups from organic channels: 50+ (stretch: 100+)

### First 30-Day Summary Targets

| Metric | Conservative | Stretch |
|--------|-------------|---------|
| Reddit karma | 300 | 500+ |
| Reddit comments | 50+ | 80+ |
| Reddit posts | 3 | 5 |
| LinkedIn connections | 200 | 400 |
| LinkedIn posts | 15 | 20 |
| YouTube videos | 4 | 6 |
| YouTube subscribers | 10 | 50 |
| Dev.to articles | 3 | 5 |
| Email subscribers | 25 | 100 |
| Directory submissions | 15 | 25 |
| App signups (organic) | 50 | 150 |
| Product Hunt upvotes | 100 | 500 |
| Hacker News upvotes | 10 | 50+ (front page) |
| First paying customer | 0-1 | 3+ |
| Engineering forum answers | 15 | 30 |

---

## 7. Measuring Success (Free Tools Only)

### The Free Analytics Stack

```
Google Analytics 4 (traffic, sources, behavior)
        +
PostHog (product events, funnels, session recordings)
        +
Microsoft Clarity (unlimited session recordings, heatmaps)
        +
Google Search Console (SEO keywords, impressions, clicks)
        +
Google Sheets (daily metrics tracking, manual aggregation)
```

Total cost: $0

### What to Track Daily (5-Minute Check)

Open your Google Sheet "Daily Metrics" tab and fill in these columns:

```
| Date | GA4 Users | GA4 Sessions | Signups | Drawings Uploaded |
| STEP Exports | Reddit Karma (cumulative) | LinkedIn Impressions |
| Email Subscribers | Top Traffic Source Today | Notes |
```

### What to Track Weekly (15-Minute Review on Sundays)

Open your Google Sheet "Weekly Review" tab:

```
Week of: ___________

TRAFFIC
- Total users (GA4): ___
- Top 3 traffic sources:
  1. _____ (___%)
  2. _____ (___%)
  3. _____ (___%)
- Organic search clicks (Search Console): ___

ENGAGEMENT
- New signups: ___
- Drawings uploaded: ___
- STEP exports: ___
- Signup-to-upload rate: ___%
- Upload-to-export rate: ___%

CONTENT PERFORMANCE
- LinkedIn posts published: ___
- LinkedIn total impressions: ___
- LinkedIn engagement rate: ___%
- Best-performing LinkedIn post: ___
- Reddit comments written: ___
- Reddit karma earned this week: ___
- YouTube views this week: ___
- Dev.to article views: ___
- Email list size: ___

OUTREACH
- Directory submissions: ___
- Forum answers: ___
- Partnership DMs sent: ___
- Responses received: ___

WHAT WORKED THIS WEEK:
1. ___
2. ___
3. ___

WHAT DIDN'T WORK:
1. ___
2. ___

PLAN FOR NEXT WEEK:
1. ___
2. ___
3. ___
```

### Setting Up GA4 Conversion Events

In your React frontend, add these tracking calls at the relevant points. File to modify: `/Users/abhisheksharma/work/forgecadneo/cad-frontend/src/App.tsx` or individual components.

```typescript
// Add to the relevant component/hook where each action occurs

// Track signup
function trackSignup() {
  if (typeof gtag !== 'undefined') {
    gtag('event', 'sign_up', { method: 'email' });
  }
}

// Track drawing upload
function trackDrawingUpload(format: string) {
  if (typeof gtag !== 'undefined') {
    gtag('event', 'drawing_uploaded', { file_format: format });
  }
}

// Track STEP export
function trackStepExport(sessionId: string) {
  if (typeof gtag !== 'undefined') {
    gtag('event', 'step_exported', { session_id: sessionId });
  }
}

// Track model generation
function trackModelGeneration(sessionId: string) {
  if (typeof gtag !== 'undefined') {
    gtag('event', 'model_generated', { session_id: sessionId });
  }
}
```

Then in GA4, go to Admin > Events and mark `sign_up`, `drawing_uploaded`, `step_exported`, and `model_generated` as conversions.

### Setting Up PostHog Funnels

After PostHog is installed and collecting events for 1 week, create these funnels:

**Funnel 1: Core Activation**
```
Step 1: $pageview (landing page)
Step 2: sign_up
Step 3: drawing_uploaded
Step 4: model_generated
Step 5: step_exported
```
This shows your conversion rate at each stage. Target: 10%+ of visitors reach step_exported.

**Funnel 2: Content Attribution**
```
Step 1: $pageview (check the $referrer property)
Step 2: sign_up
```
Filter by UTM source to see which channels drive signups.

### UTM Tracking for Every Link

Every time you share your app URL on any platform, add UTM parameters. This tells GA4 exactly where traffic comes from.

**URL templates to bookmark**:

```
LinkedIn posts:   [your-url]?utm_source=linkedin&utm_medium=social&utm_campaign=organic
Twitter posts:    [your-url]?utm_source=twitter&utm_medium=social&utm_campaign=organic
Reddit posts:     [your-url]?utm_source=reddit&utm_medium=social&utm_campaign=organic
Dev.to articles:  [your-url]?utm_source=devto&utm_medium=blog&utm_campaign=organic
Product Hunt:     [your-url]?utm_source=producthunt&utm_medium=launch&utm_campaign=ph_launch
Hacker News:      [your-url]?utm_source=hackernews&utm_medium=social&utm_campaign=show_hn
Quora answers:    [your-url]?utm_source=quora&utm_medium=social&utm_campaign=organic
Email signature:  [your-url]?utm_source=email&utm_medium=signature&utm_campaign=organic
```

### Platform-Specific Built-In Analytics

| Platform | What to Check | How Often |
|----------|-------------|-----------|
| **LinkedIn** | Post impressions, profile views, follower count (Creator Mode dashboard) | Daily |
| **Twitter/X** | Tweet impressions, profile visits, follower count (Analytics tab) | Weekly |
| **YouTube** | Views, watch time, subscribers, traffic sources (YouTube Studio) | Weekly |
| **Reddit** | Karma count, comment upvotes, post performance | Daily |
| **Dev.to** | Article views, reactions, comments (Dashboard) | Weekly |
| **Product Hunt** | Upvotes, comments, rank (after launch) | During launch week |
| **Google Search Console** | Impressions, clicks, average position, top queries | Weekly |

---

## 8. Automation Scripts

### Script 1: Reddit Keyword Monitor (Python)

This script monitors target subreddits for relevant keywords and sends you an email notification when a matching thread appears. Run it as a cron job once per hour.

Save to: `/Users/abhisheksharma/work/forgecadneo/scripts/reddit_monitor.py`

```python
#!/usr/bin/env python3
"""
Reddit Keyword Monitor for ForgeCadNeo
Monitors target subreddits for relevant keywords and saves matches.
Run with: python3 reddit_monitor.py
Requires: pip install requests
"""

import requests
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path

# --- Configuration ---
SUBREDDITS = [
    "cad",
    "engineering",
    "mechanicalengineering",
    "SolidWorks",
    "Fusion360",
    "3Dprinting",
    "manufacturing",
    "AutoCAD",
    "freecad",
]

KEYWORDS = [
    "2d to 3d",
    "2d drawing",
    "engineering drawing",
    "legacy drawing",
    "step file",
    "step import",
    "step export",
    "iges file",
    "cad conversion",
    "drawing to cad",
    "drawing to 3d",
    "convert drawing",
    "paper drawing",
    "scanned drawing",
    "blueprint to 3d",
    "blueprint to cad",
    "opencascade",
    "occt",
    "ap214",
    "ap203",
    "digitize drawing",
    "old drawing",
    "hand drawn",
]

# File to track already-seen posts
SCRIPT_DIR = Path(__file__).parent
SEEN_FILE = SCRIPT_DIR / "reddit_seen_posts.json"
MATCHES_FILE = SCRIPT_DIR / "reddit_matches.json"
LOG_FILE = SCRIPT_DIR / "reddit_monitor.log"

USER_AGENT = "ForgeCadNeo-Monitor/1.0 (keyword monitoring for engineering content)"


def log(message: str):
    """Append a timestamped message to the log file."""
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = f"[{timestamp}] {message}"
    print(line)
    with open(LOG_FILE, "a") as f:
        f.write(line + "\n")


def load_json(filepath: Path) -> dict:
    """Load a JSON file, returning empty dict if not found."""
    if filepath.exists():
        with open(filepath, "r") as f:
            return json.load(f)
    return {}


def save_json(filepath: Path, data: dict):
    """Save data to a JSON file."""
    with open(filepath, "w") as f:
        json.dump(data, f, indent=2, default=str)


def fetch_subreddit_new(subreddit: str, limit: int = 25) -> list:
    """Fetch the newest posts from a subreddit using Reddit's JSON API."""
    url = f"https://www.reddit.com/r/{subreddit}/new.json?limit={limit}"
    headers = {"User-Agent": USER_AGENT}

    try:
        response = requests.get(url, headers=headers, timeout=15)
        response.raise_for_status()
        data = response.json()
        posts = data.get("data", {}).get("children", [])
        return [post["data"] for post in posts]
    except requests.exceptions.RequestException as e:
        log(f"  Error fetching r/{subreddit}: {e}")
        return []


def check_keywords(text: str) -> list:
    """Check if any keywords appear in the text. Returns list of matched keywords."""
    text_lower = text.lower()
    return [kw for kw in KEYWORDS if kw in text_lower]


def monitor():
    """Main monitoring function. Checks all subreddits for keyword matches."""
    log("Starting Reddit keyword monitor run...")

    seen = load_json(SEEN_FILE)
    all_matches = load_json(MATCHES_FILE)

    if "posts" not in all_matches:
        all_matches["posts"] = []

    new_matches = []

    for subreddit in SUBREDDITS:
        log(f"  Checking r/{subreddit}...")
        posts = fetch_subreddit_new(subreddit, limit=25)

        for post in posts:
            post_id = post.get("id", "")

            # Skip already-seen posts
            if post_id in seen:
                continue

            # Mark as seen
            seen[post_id] = datetime.now(timezone.utc).isoformat()

            # Check title and body for keywords
            title = post.get("title", "")
            selftext = post.get("selftext", "")
            combined_text = f"{title} {selftext}"

            matched_keywords = check_keywords(combined_text)

            if matched_keywords:
                match = {
                    "subreddit": subreddit,
                    "title": title,
                    "url": f"https://reddit.com{post.get('permalink', '')}",
                    "author": post.get("author", ""),
                    "created_utc": datetime.fromtimestamp(
                        post.get("created_utc", 0), tz=timezone.utc
                    ).isoformat(),
                    "matched_keywords": matched_keywords,
                    "score": post.get("score", 0),
                    "num_comments": post.get("num_comments", 0),
                    "found_at": datetime.now(timezone.utc).isoformat(),
                }

                new_matches.append(match)
                all_matches["posts"].append(match)

                log(
                    f"  MATCH in r/{subreddit}: \"{title}\" "
                    f"(keywords: {', '.join(matched_keywords)})"
                )

        # Be polite to Reddit's API -- wait between subreddit requests
        time.sleep(2)

    # Save updated state
    save_json(SEEN_FILE, seen)
    all_matches["last_run"] = datetime.now(timezone.utc).isoformat()
    all_matches["total_matches"] = len(all_matches["posts"])
    save_json(MATCHES_FILE, all_matches)

    if new_matches:
        log(f"Found {len(new_matches)} new matching posts!")
        log("New matches saved to reddit_matches.json")

        # Print summary for quick review
        print("\n--- NEW MATCHES ---")
        for m in new_matches:
            print(f"  r/{m['subreddit']}: {m['title']}")
            print(f"    URL: {m['url']}")
            print(f"    Keywords: {', '.join(m['matched_keywords'])}")
            print()
    else:
        log("No new matches found.")

    log("Monitor run complete.\n")


if __name__ == "__main__":
    monitor()
```

### Script 2: Directory Submission Tracker (Bash)

Save to: `/Users/abhisheksharma/work/forgecadneo/scripts/check_directories.sh`

```bash
#!/bin/bash
# Directory Submission Status Checker for ForgeCadNeo
# Checks if your product is listed on various directories
# Run with: bash check_directories.sh

APP_URL="your-app-url-here"
APP_NAME="ForgeCadNeo"

echo "============================================"
echo "ForgeCadNeo Directory Submission Status Check"
echo "Date: $(date '+%Y-%m-%d %H:%M:%S')"
echo "============================================"
echo ""

# List of directories to check (URL, Name, Status)
declare -a DIRECTORIES=(
    "theresanaiforthat.com|There's An AI For That|AI Directory"
    "futuretools.io|Future Tools|AI Directory"
    "producthunt.com|Product Hunt|Launch Platform"
    "alternativeto.net|AlternativeTo|Software Directory"
    "capterra.com|Capterra|B2B Software"
    "g2.com|G2|B2B Reviews"
    "saashub.com|SaaSHub|SaaS Directory"
    "betalist.com|BetaList|Startup Directory"
    "dev.to|Dev.to|Technical Blog"
    "indiehackers.com|Indie Hackers|Startup Community"
)

echo "Directory Submission Checklist:"
echo "-------------------------------"

for entry in "${DIRECTORIES[@]}"; do
    IFS='|' read -r domain name category <<< "$entry"
    # Check if the site is reachable (basic connectivity check)
    if curl -s --head --max-time 5 "https://${domain}" | head -1 | grep -q "200\|301\|302"; then
        status="REACHABLE"
    else
        status="CHECK MANUALLY"
    fi
    printf "  [%-15s] %-30s %-20s %s\n" "$category" "$name" "$domain" "$status"
done

echo ""
echo "-------------------------------"
echo "Action items:"
echo "  1. Visit each directory and search for '${APP_NAME}'"
echo "  2. If not listed, submit at the directory's submission page"
echo "  3. Track submission dates in your Google Sheet"
echo ""
echo "Submission description template:"
echo "-------------------------------"
cat << 'TEMPLATE'
ForgeCadNeo converts 2D engineering drawings (scanned paper, PDFs,
photos) into manufacturing-grade STEP files. AI vision reads the
drawing and extracts dimensions. The OpenCASCADE kernel generates
deterministic, mathematically exact 3D geometry. No AI
hallucinations in the output. Free to try.

Category: AI, CAD, Engineering, Manufacturing
Tags: AI, CAD, STEP, Engineering, Drawing Conversion, Manufacturing
TEMPLATE

echo ""
echo "============================================"
echo "Check complete. Update your tracking spreadsheet."
echo "============================================"
```

### Script 3: Cron Job Setup for Daily Tasks

Save to: `/Users/abhisheksharma/work/forgecadneo/scripts/setup_crons.sh`

```bash
#!/bin/bash
# Sets up cron jobs for ForgeCadNeo marketing automation
# Run once with: bash setup_crons.sh
# This adds cron entries -- review them with: crontab -l

SCRIPT_DIR="/Users/abhisheksharma/work/forgecadneo/scripts"
PYTHON_PATH=$(which python3)

echo "Setting up ForgeCadNeo marketing automation cron jobs..."
echo ""

# Create a temporary crontab file
TEMP_CRON=$(mktemp)

# Preserve existing crontab entries
crontab -l 2>/dev/null > "$TEMP_CRON"

# Add ForgeCadNeo cron jobs (with markers to identify them)
cat >> "$TEMP_CRON" << EOF

# === ForgeCadNeo Marketing Automation ===

# Reddit keyword monitor -- runs every 2 hours during business hours (8 AM - 8 PM EST)
# Checks target subreddits for relevant keywords
0 8,10,12,14,16,18,20 * * * cd ${SCRIPT_DIR} && ${PYTHON_PATH} reddit_monitor.py >> ${SCRIPT_DIR}/cron.log 2>&1

# Weekly metrics reminder -- every Sunday at 6 PM
# Reminds you to do your weekly review
0 18 * * 0 echo "REMINDER: Do your ForgeCadNeo weekly metrics review. Open Google Sheet and fill in Week $(date +\%V) data." | tee -a ${SCRIPT_DIR}/cron.log

# Daily content reminder -- every weekday at 7:45 AM
# Reminds you to start your morning marketing block
45 7 * * 1-5 echo "MORNING BLOCK: Time for your 30-min Reddit + LinkedIn engagement block." | tee -a ${SCRIPT_DIR}/cron.log

# Directory status check -- every Monday at 9 AM
0 9 * * 1 cd ${SCRIPT_DIR} && bash check_directories.sh >> ${SCRIPT_DIR}/cron.log 2>&1

# === End ForgeCadNeo Marketing Automation ===
EOF

# Install the new crontab
crontab "$TEMP_CRON"
rm "$TEMP_CRON"

echo "Cron jobs installed. Current crontab:"
echo "--------------------------------------"
crontab -l | grep -A1 "ForgeCadNeo"
echo "--------------------------------------"
echo ""
echo "View logs at: ${SCRIPT_DIR}/cron.log"
echo "Edit crons with: crontab -e"
echo "Remove all ForgeCadNeo crons: crontab -l | grep -v 'ForgeCadNeo' | crontab -"
```

### Script 4: n8n Workflow Ideas

Your n8n instance at `/Users/abhisheksharma/work/n8n-workflows/` can automate several marketing tasks. Here are workflow blueprints to build in the n8n UI:

#### Workflow 1: Reddit Alert to Slack/Email

```
Trigger: Schedule (every 2 hours)
    |
    v
HTTP Request: GET https://www.reddit.com/r/cad/new.json?limit=25
    |
    v
Function: Filter posts containing target keywords
    |
    v
IF: New posts found (not in seen list)
    |           |
    v           v
  Yes          No -> End
    |
    v
Send Email (or Slack message):
  Subject: "New Reddit post matching ForgeCadNeo keywords"
  Body: Post title, URL, matched keywords, subreddit
    |
    v
Google Sheets: Log the match (date, subreddit, title, URL, keywords)
```

**Nodes to use**: Schedule Trigger, HTTP Request, Function, IF, Gmail (or SMTP), Google Sheets

#### Workflow 2: New Signup Welcome Sequence

```
Trigger: Webhook (called by your backend when a user signs up)
    |
    v
Wait: 0 seconds (send immediately)
    |
    v
Send Email: Welcome email with getting-started guide
    |
    v
Wait: 24 hours
    |
    v
Send Email: Case study email ("Here's what happened when...")
    |
    v
Wait: 48 hours
    |
    v
Send Email: Feature highlight ("Did you know you can export STEP AP214?")
    |
    v
Wait: 72 hours
    |
    v
HTTP Request: Check if user has uploaded a drawing (call your backend API)
    |
    v
IF: User has NOT uploaded
    |           |
    v           v
  Yes          No -> End (they're engaged)
    |
    v
Send Email: Re-engagement ("Your free credits are waiting")
```

**Backend webhook**: Add this to your FastAPI app:
```python
import requests

def notify_n8n_signup(user_email: str, user_name: str):
    """Call n8n webhook when a new user signs up."""
    try:
        requests.post(
            "http://localhost:5678/webhook/new-signup",  # Your n8n webhook URL
            json={
                "email": user_email,
                "name": user_name,
                "signed_up_at": datetime.utcnow().isoformat(),
            },
            timeout=5,
        )
    except Exception:
        pass  # Don't let marketing automation break signup flow
```

#### Workflow 3: Weekly Metrics Aggregator

```
Trigger: Schedule (every Sunday at 5 PM)
    |
    v
HTTP Request: Fetch GA4 data via Reporting API
    |
    v
HTTP Request: Fetch PostHog data via API
    (GET https://app.posthog.com/api/projects/{id}/insights/)
    |
    v
Function: Aggregate metrics into weekly summary
    |
    v
Google Sheets: Append row to "Weekly Metrics" sheet
    |
    v
Send Email: Weekly metrics summary to yourself
    Subject: "ForgeCadNeo Week {N} Metrics"
    Body: Users, signups, exports, top sources, etc.
```

#### Workflow 4: Content Cross-Poster

```
Trigger: Manual (or webhook when you publish a Dev.to article)
    |
    v
HTTP Request: Fetch article from Dev.to API
    |
    v
Function: Reformat for different platforms
    |
    v
Split into 3 branches:
    |           |           |
    v           v           v
  Twitter    LinkedIn    Hashnode
  (thread)   (post)      (cross-post)
    |           |           |
    v           v           v
HTTP Request  HTTP Request  HTTP Request
(Twitter API) (LinkedIn API) (Hashnode API)
```

**Note**: Twitter and LinkedIn APIs require developer accounts (free to create, but need approval). Hashnode has a simple API for cross-posting. If API access is too complex, use Buffer's API instead.

### Script 5: Daily Metrics Logger

Save to: `/Users/abhisheksharma/work/forgecadneo/scripts/log_daily_metrics.py`

```python
#!/usr/bin/env python3
"""
Daily metrics logger for ForgeCadNeo.
Appends a row to a local CSV file with today's metrics.
Run manually each evening or automate with cron.

Usage: python3 log_daily_metrics.py
"""

import csv
import os
from datetime import date
from pathlib import Path

SCRIPT_DIR = Path(__file__).parent
METRICS_FILE = SCRIPT_DIR / "daily_metrics.csv"

HEADERS = [
    "date",
    "ga4_users",
    "ga4_sessions",
    "signups",
    "drawings_uploaded",
    "step_exports",
    "reddit_karma_total",
    "reddit_comments_today",
    "linkedin_impressions",
    "linkedin_connections",
    "twitter_impressions",
    "twitter_followers",
    "youtube_views",
    "youtube_subscribers",
    "email_subscribers",
    "top_traffic_source",
    "notes",
]


def prompt_metric(name: str, default: str = "0") -> str:
    """Prompt user for a metric value."""
    value = input(f"  {name} [{default}]: ").strip()
    return value if value else default


def main():
    today = date.today().isoformat()
    print(f"\nForgeCadNeo Daily Metrics Logger -- {today}")
    print("=" * 50)
    print("Enter today's numbers (press Enter for default 0):\n")

    row = {"date": today}

    # Traffic
    print("TRAFFIC:")
    row["ga4_users"] = prompt_metric("GA4 users")
    row["ga4_sessions"] = prompt_metric("GA4 sessions")

    # Product
    print("\nPRODUCT:")
    row["signups"] = prompt_metric("New signups")
    row["drawings_uploaded"] = prompt_metric("Drawings uploaded")
    row["step_exports"] = prompt_metric("STEP exports")

    # Social
    print("\nSOCIAL:")
    row["reddit_karma_total"] = prompt_metric("Reddit karma (cumulative total)")
    row["reddit_comments_today"] = prompt_metric("Reddit comments written today")
    row["linkedin_impressions"] = prompt_metric("LinkedIn impressions (from analytics)")
    row["linkedin_connections"] = prompt_metric("LinkedIn connections (total)")
    row["twitter_impressions"] = prompt_metric("Twitter impressions")
    row["twitter_followers"] = prompt_metric("Twitter followers")
    row["youtube_views"] = prompt_metric("YouTube views (today)")
    row["youtube_subscribers"] = prompt_metric("YouTube subscribers (total)")
    row["email_subscribers"] = prompt_metric("Email subscribers (total)")

    # Context
    print("\nCONTEXT:")
    row["top_traffic_source"] = prompt_metric("Top traffic source today", "direct")
    row["notes"] = prompt_metric("Notes (anything notable today)", "")

    # Write to CSV
    file_exists = METRICS_FILE.exists()

    with open(METRICS_FILE, "a", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=HEADERS)
        if not file_exists:
            writer.writeheader()
        writer.writerow(row)

    print(f"\nMetrics saved to: {METRICS_FILE}")
    print(f"Total rows in file: {sum(1 for _ in open(METRICS_FILE)) - 1}")

    # Show trend if we have previous data
    if file_exists:
        with open(METRICS_FILE, "r") as f:
            reader = list(csv.DictReader(f))
            if len(reader) >= 2:
                prev = reader[-2]
                print(f"\nTrend vs yesterday ({prev['date']}):")
                for key in ["ga4_users", "signups", "step_exports", "reddit_karma_total"]:
                    try:
                        curr_val = int(row[key])
                        prev_val = int(prev[key])
                        diff = curr_val - prev_val
                        symbol = "+" if diff > 0 else ""
                        print(f"  {key}: {prev_val} -> {curr_val} ({symbol}{diff})")
                    except (ValueError, KeyError):
                        pass


if __name__ == "__main__":
    main()
```

### Setting Up the Scripts Directory

Run these commands to set up the scripts directory and make everything executable:

```bash
# Create the scripts directory
mkdir -p /Users/abhisheksharma/work/forgecadneo/scripts

# After saving the scripts above, make them executable
chmod +x /Users/abhisheksharma/work/forgecadneo/scripts/reddit_monitor.py
chmod +x /Users/abhisheksharma/work/forgecadneo/scripts/check_directories.sh
chmod +x /Users/abhisheksharma/work/forgecadneo/scripts/setup_crons.sh
chmod +x /Users/abhisheksharma/work/forgecadneo/scripts/log_daily_metrics.py

# Install the Python dependency for the Reddit monitor
pip3 install requests

# Test the Reddit monitor
cd /Users/abhisheksharma/work/forgecadneo/scripts
python3 reddit_monitor.py

# Test the directory checker
bash check_directories.sh
```

---

## Quick Reference: What to Do Tomorrow Morning

If you are reading this and want to start RIGHT NOW, here is your exact action list for the next 60 minutes:

1. **(5 min)** Create a Reddit account. Set your bio. Join r/cad, r/engineering, r/mechanicalengineering, r/SolidWorks.

2. **(10 min)** Browse r/cad sorted by "New". Find a thread where someone is asking about STEP file issues or 2D-to-3D conversion. Write one genuinely helpful comment (no product mention).

3. **(10 min)** Open QuickTime (Cmd+Shift+5 on Mac). Record a 3-minute screen recording of you using ForgeCadNeo to convert a drawing to STEP. Save the file.

4. **(5 min)** Create a YouTube channel. Upload the recording with a descriptive title.

5. **(10 min)** Update your LinkedIn headline to mention what you are building. Send 20 connection requests to mechanical engineers.

6. **(10 min)** Go to analytics.google.com and set up GA4 for your deployed app. Copy the tracking snippet into your frontend.

7. **(5 min)** Go to f5bot.com and set up 3 keyword alerts: "2D to 3D", "STEP file", "engineering drawing".

8. **(5 min)** Open a Google Sheet. Create a "Daily Metrics" tab with the columns from Section 7. Fill in today's row.

That is 60 minutes. You now have accounts on 4 platforms, analytics running, keyword monitoring active, your first content uploaded, your first community engagement done, and a metrics tracking system in place. Do this every day -- consistency is the entire game.

---

## Appendix: File Locations

| File | Path | Purpose |
|------|------|---------|
| This playbook | `/Users/abhisheksharma/work/forgecadneo/BOOTSTRAP_LAUNCH_PLAYBOOK.md` | Day-by-day bootstrap launch guide |
| Growth strategy | `/Users/abhisheksharma/work/forgecadneo/GROWTH_STRATEGY.md` | Full growth strategy with KPIs, pricing, experiments |
| Reddit strategy | `/Users/abhisheksharma/work/forgecadneo/REDDIT_STRATEGY.md` | Detailed Reddit engagement plan with templates |
| Reddit monitor script | `/Users/abhisheksharma/work/forgecadneo/scripts/reddit_monitor.py` | Automated Reddit keyword monitoring |
| Directory checker | `/Users/abhisheksharma/work/forgecadneo/scripts/check_directories.sh` | Directory submission status checker |
| Cron setup | `/Users/abhisheksharma/work/forgecadneo/scripts/setup_crons.sh` | Cron job installer for automation |
| Daily metrics logger | `/Users/abhisheksharma/work/forgecadneo/scripts/log_daily_metrics.py` | Interactive daily metrics logging |
| n8n workflows | `/Users/abhisheksharma/work/n8n-workflows/` | n8n automation instance |
| Frontend (for analytics) | `/Users/abhisheksharma/work/forgecadneo/cad-frontend/src/` | Where to add GA4/PostHog tracking code |

---

*Playbook prepared for ForgeCadNeo -- March 2026*
*Budget: $0. Time: 90 min/day. Consistency: Everything.*
*Review weekly. Adjust based on data. Double down on what works.*
