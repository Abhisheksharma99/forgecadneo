# ForgeCad Neo - AI-Powered CAD Reconstruction

Production-ready multi-tenant CAD application with AI-assisted 3D model generation from engineering drawings.

## 🚀 Quick Start

See `SETUP_GUIDE.md` for detailed instructions.

```bash
# 1. Start PostgreSQL
docker-compose up -d

# 2. Start Backend
cd cad-backend && uvicorn app.main:app --reload

# 3. Start Frontend
cd cad-frontend && npm run dev
```

**Default Login**: admin@forgecad.local / admin123

## 📚 Documentation

- API Docs: http://localhost:8000/docs
- Full Setup Guide: `SETUP_GUIDE.md`
- Architecture: `ARCHITECTURE.md`

EOF
README