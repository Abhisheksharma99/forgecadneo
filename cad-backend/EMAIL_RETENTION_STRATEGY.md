# ForgeCadNeo Email Retention & Conversion Strategy

## System Architecture

**Email Provider**: Brevo (already integrated)
**Sender**: "Abhishek from ForgeCad Neo" <noreply@neocodehub.com>
**Reply-To**: abhisheksharma999r@gmail.com (founder personal inbox)
**BCC**: abhisheksharma999r@gmail.com (founder gets a copy of every email)
**Tracking**: forgecad_email_events table with A/B variant logging

---

## Email Sequence Overview

| # | Email Type | Trigger | Timing | Goal |
|---|-----------|---------|--------|------|
| 1 | Welcome | Email verified | Immediate | Activate (first generation) |
| 2 | First Gen Follow-up | 1 generation + inactive | 24h after gen | Retain (second session) |
| 3 | Credits Remaining | Has credits + 48h inactive | 48h after last login | Retain (use remaining credits) |
| 4 | Credits Exhausted | Free credits = 0 | 1h after exhaustion | Convert (upgrade to Pro) |
| 5 | Feedback Request | Day 7 after signup | Day 7 | Engage + product insight |

---

## Email 1: Welcome Email

### Timing
- **Trigger**: Immediately after user.is_verified flips to True
- **Window**: Within 2 hours of signup (batch processor runs hourly)
- **Alternative**: Call send_welcome_email() directly in the verification endpoint for instant delivery

### Subject Lines (A/B Test)
- **A**: "Your 3 free CAD generations are ready, {name}"
- **B**: "{name}, your AI CAD workspace is live"

### Psychological Triggers
1. **Endowed Progress Effect**: Frame the 3 credits as something they already OWN, not something they need to earn. "You now have 3 free credits" vs "You can earn credits."
2. **Specific Next Action**: Give them an exact prompt to copy-paste ("M8 hex bolt with 20mm thread length") so the barrier to first generation is zero.
3. **Time Anchoring**: "Takes 30 seconds" removes the time-commitment objection.
4. **Social Proof (Implicit)**: "Most engineers start with a simple mechanical part" normalizes the action.

### CTA Strategy
- Primary CTA: "Open Your Workspace" (links to /workspace, not homepage)
- Secondary CTA: "Reply to this email" for personalized help
- No pricing or upgrade mentions -- pure activation focus

### Incentive
- None needed. The 3 free credits ARE the incentive. Drawing attention to them is sufficient.

### Key Metric
- **Activation Rate**: % of welcome email recipients who generate their first model within 48h
- Target: 40%+

---

## Email 2: First Generation Follow-up

### Timing
- **Trigger**: User has exactly 1 generation AND hasn't logged in for 20+ hours
- **Window**: 20-72 hours after first generation
- **Why 24h, not 48h**: The "second session" is the most critical retention moment. If they don't return within 24-48h, the probability of return drops to ~15%.

### Subject Lines (A/B Test)
- **A**: "{name}, your first model turned out great -- here's what's next"
- **B**: "Nice first build, {name}. Here are 2 ideas to try next"

### Psychological Triggers
1. **Competence Reinforcement**: "Your first model turned out great" validates their effort and creates positive association.
2. **Curiosity Gap**: Show 3 progressively impressive capabilities (refine, sketch upload, assembly) that they haven't tried yet.
3. **Finite Resource Awareness**: "{remaining} credits remaining" creates gentle urgency.
4. **Zeigarnik Effect**: Presenting the "next steps" list creates an incomplete task that the brain wants to finish.

### CTA Strategy
- Primary CTA: "Continue Building" (implies momentum, not starting over)
- Each suggestion links to /workspace (single entry point, less friction)
- Reply CTA: "Tell me what you're building" -- opens a conversation

### Incentive
- None. The remaining credits and new feature discovery are the motivation.

### Key Metric
- **Day 3 Return Rate**: % of first-gen users who return within 72h of this email
- Target: 30%+

---

## Email 3: Credits Remaining Reminder

### Timing
- **Trigger**: User has unused credits, at least 1 generation, 48h+ since last login, free tier only
- **Window**: 48-168 hours of inactivity (don't send after a week -- they're gone)
- **Why 48h**: Short enough that they remember the product, long enough that it doesn't feel pushy.

### Subject Lines (A/B Test)
- **A**: "{name}, you still have {credits} unused generations left"
- **B**: "Your AI credits expire with inactivity -- use them, {name}"

### Psychological Triggers
1. **Loss Aversion**: This is the dominant play. "Unused credits sitting in your account" triggers the fear of wasted value. Variant B makes it explicit with "expire."
2. **Sunk Cost Reframe**: They already invested time in signing up and trying the tool. Not using the remaining credits means that investment was wasted.
3. **Decision Fatigue Removal**: Provide 3 ready-to-paste prompts so they don't have to think about what to generate.
4. **Big Credit Number Display**: The large "2" or "1" visually emphasizes what they're leaving on the table.

### CTA Strategy
- Primary CTA: "Use Your Credits" (action-oriented, specific)
- Ready-to-use prompts that are genuinely impressive (planetary gear, Raspberry Pi case, dovetail joint)
- Reply CTA: "If something didn't work, tell me" -- shows you care about their experience, not just their money

### Incentive
- None. The existing unused credits are the incentive. Adding more would dilute the urgency.

### Key Metric
- **Reactivation Rate**: % of recipients who log in within 48h of this email
- Target: 20%+

---

## Email 4: Credits Exhausted (Upgrade Nudge)

### Timing
- **Trigger**: UserCredit.remaining hits 0, free tier only
- **Window**: 1 hour after last generation (not immediate -- let the endorphins settle)
- **Why 1h, not immediately**: Sending instantly feels transactional. 1 hour lets them process the experience and miss the tool before the email arrives.

### Subject Lines (A/B Test)
- **A**: "{name}, you used all 3 free generations (that's a good sign)"
- **B**: "You hit the limit -- unlock 50 more for less than a coffee/day"

### Psychological Triggers
1. **Momentum Preservation**: "You were on a roll" implies stopping now wastes the momentum they built.
2. **Self-Selection Compliment**: "Most people never use a single credit. You used all of them." This is social proof + identity reinforcement -- they're in the minority who found value.
3. **Price Anchoring**: Rs 3,999/mo is abstract. Rs 133/day is concrete. Rs 80/model makes the per-unit value clear. "Less than chai and samosa" makes it relatable for Indian audience.
4. **Zero-Risk Framing**: "Your existing models and projects are saved" removes the fear of losing work.
5. **No Hard Sell**: The closing line says "No pressure" and invites a reply for team pricing discussion.

### CTA Strategy
- Primary CTA: "View Plans & Upgrade" (links to /pricing)
- Pro tier is the hero (most users won't jump to Enterprise)
- Enterprise mentioned as a one-liner for aspirational anchoring
- Reply CTA: Soft-sell for team/custom pricing

### Incentive
- **Consider offering**: A 24h "comeback credit" (1 bonus credit) if they don't upgrade within 3 days. This is a separate drip, not in this email.
- **Do NOT discount Pro**: Discounting the Rs 3,999 price this early devalues the product and sets a bad precedent.

### Key Metric
- **Free-to-Pro Conversion Rate**: % of credit-exhausted free users who upgrade within 7 days
- Target: 5-8% (industry benchmark for dev tools)

---

## Email 5: Feedback Request

### Timing
- **Trigger**: 7 days after signup, regardless of activity level
- **Window**: Day 7 to Day 10 (if batch processor is behind)
- **Why Day 7**: Long enough to form an opinion, short enough that the experience is fresh. Aligns with standard NPS survey timing.

### Subject Lines (A/B Test)
- **A**: "{name}, quick question (+ 3 bonus credits for your reply)"
- **B**: "What should we build next? You decide, {name}"

### Psychological Triggers
1. **Reciprocity**: Offering 3 credits BEFORE they do anything creates obligation to respond.
2. **Identity Appeal**: "As an engineer" and "your opinion matters" taps into professional identity.
3. **Specificity**: 3 targeted questions instead of "give us feedback" reduces cognitive load.
4. **Low Friction**: "Even a one-liner helps" lowers the bar for response.
5. **Personalization by Activity**: The email body changes based on usage (0 gens vs 1-2 vs 3+), making it feel individually written.
6. **Founder Direct Line**: "This goes straight to my inbox" creates intimacy and importance.

### CTA Strategy
- NO button CTA. The action IS replying to the email. Adding a button would split attention.
- The credit incentive box is the visual anchor
- Questions are numbered (creates a template for response)

### Incentive
- **3 bonus generation credits** for any reply
- Granted manually within 24h (as promised in email)
- Manual granting is intentional: it creates a second touchpoint where you can respond personally

### Key Metric
- **Reply Rate**: % of recipients who reply
- Target: 10-15% (high for email, realistic for founder-personal emails)
- **NPS Proxy**: Sentiment of replies (positive/negative/neutral)

---

## Optimal Send Times

### For Indian Audience (Primary)
- **Best**: 10:00-11:00 AM IST (Tuesday-Thursday)
- **Good**: 2:00-3:00 PM IST (post-lunch check)
- **Avoid**: Monday mornings (inbox overwhelm), Friday afternoons (weekend mode), weekends

### For Global Audience
- **Strategy**: Send based on user's timezone (derive from IP at signup or use Brevo's send-time optimization)
- **Fallback**: 10:00 AM in the user's estimated timezone

### Implementation
The batch processor runs hourly. For optimal timing:
1. Store estimated timezone in user profile (from signup IP)
2. Process users in timezone-grouped batches
3. For now (MVP): run the batch at 10:00 AM IST daily (adequate for Indian-majority user base)

---

## Spam Filter Avoidance

### Technical Requirements (Already Met)
- [x] SPF record for neocodehub.com domain
- [x] DKIM signing via Brevo
- [x] DMARC policy configured
- [x] Proper From/Reply-To headers
- [x] Physical address in footer (add if missing)

### Content Rules
1. **No spam trigger words**: Avoid "FREE!!!", "Act now!", "Limited time offer", excessive caps, or multiple exclamation marks. Our emails already avoid this.
2. **Text-to-image ratio**: Keep images minimal. Our emails are text-heavy with inline CSS -- this is ideal.
3. **Personalization**: Using {name} in subject and body improves deliverability score.
4. **Unsubscribe link**: Present in every email footer (CAN-SPAM / GDPR requirement).
5. **List hygiene**: Don't email unverified users. Don't email users who bounced previously.
6. **Volume ramping**: When first deploying, start with 50 emails/day and ramp up over 2 weeks. Sudden volume spikes trigger spam filters.

### Brevo-Specific
- Use Brevo's dedicated IP (if on paid plan) instead of shared IP
- Enable Brevo's engagement tracking to build sender reputation
- Set up Brevo webhook to process bounces and automatically suppress those addresses

---

## Unsubscribe Handling

### Architecture
1. **Unsubscribe link** in every retention/marketing email footer
2. **One-click unsubscribe**: Link goes to /unsubscribe?email=xxx -- no login required
3. **Confirmation page**: Shows "You've been unsubscribed" with optional reason field
4. **Database**: forgecad_email_unsubscribes table tracks who opted out
5. **Enforcement**: retention_email_service checks unsubscribe table before sending
6. **Scope**: Unsubscribe only affects retention/marketing emails. Transactional emails (verification, password reset, payment receipts) are never suppressed.

### Legal Compliance
- **CAN-SPAM**: Unsubscribe honored within 10 business days (we do it instantly)
- **GDPR**: Consent basis is "legitimate interest" for existing customers; unsubscribe = withdrawal
- **Indian IT Act**: No specific email marketing law, but following CAN-SPAM standards is best practice

### Re-engagement
- After unsubscribe, the ONLY email they receive is transactional
- No "we miss you" emails to unsubscribed users (this violates trust and law)

---

## Metrics to Track

### Per-Email Metrics
| Metric | How to Track | Target |
|--------|-------------|--------|
| **Delivery Rate** | Brevo API response + webhook | >98% |
| **Open Rate** | Brevo tracking pixel (webhook) | 35-50% (founder emails perform well) |
| **Click Rate** | Brevo link tracking | 8-15% |
| **Reply Rate** | Manual count from Gmail inbox | 5-15% |
| **Unsubscribe Rate** | forgecad_email_unsubscribes | <0.5% per email |
| **Bounce Rate** | Brevo webhook (hard/soft) | <2% |
| **Spam Complaint Rate** | Brevo webhook | <0.1% |

### Funnel Metrics
| Metric | Definition | Target |
|--------|-----------|--------|
| **Activation Rate** | % of signups who generate within 48h | 40%+ |
| **Day 3 Return** | % of first-gen users who return within 72h | 30%+ |
| **Credit Utilization** | % of free credits used (free tier) | 70%+ |
| **Free-to-Pro Conversion** | % of credit-exhausted users who upgrade within 7d | 5-8% |
| **Day 7 Retention** | % of signups active on day 7 | 25%+ |
| **Feedback Response Rate** | % of day-7 emails that get a reply | 10-15% |

### A/B Test Analysis
- Each email type has 2 subject line variants (A/B)
- Split is deterministic 50/50 based on user ID hash (no randomness)
- Measure: open rate, click rate, and conversion per variant
- Declare winner after 100+ sends per variant with p < 0.05
- Winner becomes the new default; create a new challenger variant

### Dashboard
The /api/admin/retention/dashboard endpoint provides:
- User funnel counts (total, verified, active, zero-credits, by tier)
- Emails sent in last 7 days by type
- A/B variant distribution

---

## Implementation Checklist

### Already Done
- [x] Brevo integration (email_service.py)
- [x] User model with last_login, subscription_tier, is_verified
- [x] Credit model with balance tracking
- [x] Outreach model for email logging
- [x] Admin security middleware

### New Files Created
- [x] `app/services/retention_email_service.py` -- All 5 email templates + batch processor
- [x] `app/api/retention.py` -- Admin API for triggering, previewing, monitoring
- [x] `app/models/email_event.py` -- Dedicated tracking model (migration needed)

### Remaining Steps
1. **Register the router**: Add `from app.api.retention import router as retention_router` to main.py and include it
2. **Run migration**: Create Alembic migration for forgecad_email_events and forgecad_email_unsubscribes tables
3. **Add unsubscribe endpoint**: Public (no auth) endpoint at /api/unsubscribe to handle one-click unsubscribe
4. **Add unsubscribe page**: Frontend page at /unsubscribe with confirmation UI
5. **Schedule the batch**: Add APScheduler or cron job to call process_retention_emails() hourly
6. **Hook welcome email**: Call send_welcome_email() directly in the email verification endpoint for instant delivery
7. **Hook credits exhausted**: Call send_credits_exhausted_email() from deduct_credit() when remaining hits 0
8. **Brevo webhooks**: Configure Brevo to POST delivery/open/click events to update EmailEvent status
9. **Volume ramp**: Start with 50 emails/day for the first 2 weeks, then remove the limit

---

## Cost Analysis

### Brevo Pricing (as of 2026)
- Free tier: 300 emails/day
- Starter: $9/mo for 5,000 emails/mo
- At 5 emails per user lifecycle, 300 free emails/day supports ~60 new signups/day
- At current growth, the free Brevo tier should be sufficient for months

### Credit Cost of Incentives
- Feedback email offers 3 bonus credits per reply
- At 10% reply rate and 100 users/month: 30 credits/month
- Cost of 30 credits: effectively zero (API cost per generation is ~$0.02-0.05)
- ROI: Each reply gives product insight worth far more than $1.50 in API costs
