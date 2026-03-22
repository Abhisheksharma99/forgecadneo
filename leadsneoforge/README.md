# LeadsNeoForge

Lead generation and marketing automation platform extracted from ForgeCadNeo.

## Architecture

```
Leadsneoforge/
├── lead-backend/           # FastAPI backend - CAD viewer & lead capture
│   ├── app/
│   │   ├── api/            # API routes (viewer, contact)
│   │   ├── services/       # Business logic (viewer, email, credits, orgs)
│   │   ├── models/         # SQLAlchemy database models
│   │   ├── schemas/        # Pydantic request/response schemas
│   │   ├── core/           # Config, database, security, CAD replay
│   │   ├── exporters/      # STEP/STL/IGES file exporters
│   │   ├── middleware/     # Rate limiting, geofencing
│   │   └── dependencies/   # FastAPI dependency injection
│   └── requirements.txt
│
└── automation/             # Marketing automation suite
    ├── dashboard/          # Next.js marketing dashboard (port 3001)
    ├── *.py                # Python automation scripts
    ├── automation-config.yaml
    └── requirements.txt
```

## Components

### Lead Backend (FastAPI)

Public-facing API for lead generation through a free CAD viewer tool.

**Endpoints:**
- `POST /api/viewer/upload` - Upload STL/STEP files
- `GET /api/viewer/{session_id}/stl` - Download STL preview
- `GET /api/viewer/{session_id}/step` - Download STEP file
- `GET /api/viewer/{session_id}/info` - Model metadata
- `POST /api/viewer/{session_id}/boolean` - Boolean operations
- `POST /api/viewer/{session_id}/hole` - Add holes
- `POST /api/viewer/{session_id}/fillet` - Fillet edges
- `POST /api/viewer/{session_id}/chamfer` - Chamfer edges
- `POST /api/viewer/{session_id}/shell` - Shell operation
- `POST /api/viewer/{session_id}/mirror` - Mirror operation
- `POST /api/viewer/{session_id}/scale` - Scale operation
- `POST /api/viewer/{session_id}/undo` - Undo last operation
- `POST /api/viewer/capture-lead` - Capture viewer lead
- `POST /api/contact` - Public contact form (Brevo email)

**Setup:**
```bash
cd lead-backend
pip install -r requirements.txt
cp .env.example .env  # Configure your environment
uvicorn app.main:app --reload --port 8000
```

### Automation Dashboard (Next.js)

Marketing automation dashboard for social media, outreach, and content management.

**Features:**
- Reddit monitoring, scanning, and auto-reply
- LinkedIn post generation and outreach sequences
- Twitter/X tweet generation and hashtag suggestions
- Content calendar and queue management
- Email outreach sequence generation
- Growth metrics and KPI tracking
- N8N workflow integration
- Product directory listings

**Setup:**
```bash
cd automation/dashboard
npm install
npm run dev  # Runs on port 3001
```

### Python Automation Scripts

Autonomous agents for marketing automation.

- `autonomous-agent.py` - Main autonomous agent daemon
- `agent_state.py` - Persistent state management
- `monitor-reddit.py` - Reddit keyword monitor
- `reddit-reply-bot.py` - AI-powered Reddit reply bot
- `reddit-poster.py` - Auto-poster from content queues
- `claude-bot.py` - Claude AI content generation
- `content-scheduler.py` - Multi-platform content scheduler
- `repurpose-content.py` - Content repurposing across platforms
- `run-automation.py` - Master automation orchestrator

**Setup:**
```bash
cd automation
pip install -r requirements.txt
cp .env.example .env  # Configure API keys
python run-automation.py
```

## Environment Variables

### Lead Backend
- `DATABASE_URL` - PostgreSQL connection string
- `BREVO_API_KEY` - Brevo email API key
- `BREVO_FROM_EMAIL` - Sender email address
- `FRONTEND_URL` - Frontend URL for verification links
- `BACKEND_CORS_ORIGINS` - Allowed CORS origins (JSON array)

### Automation
- `ANTHROPIC_API_KEY` - Claude API for content generation
- `REDDIT_CLIENT_ID` / `REDDIT_CLIENT_SECRET` - Reddit API
- `TWITTER_API_KEY` / `TWITTER_API_SECRET` - Twitter API
- `LINKEDIN_ACCESS_TOKEN` - LinkedIn API
