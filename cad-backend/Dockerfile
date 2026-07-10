# Multi-stage Docker build for ForgeCadNeo Geometry Engine
# Base: Conda environment with pythonOCC (OCCT requires complex dependencies)
#
# Base image: continuumio/miniconda3 (kept; anaconda/miniconda3 requires Docker Hub auth)
# Stage 1 (builder): installs apt build tools + conda cadenv + pip deps
# Stage 2 (runtime): copies cadenv, installs only runtime .so libs, no build headers

FROM continuumio/miniconda3:latest AS builder

# Build-time system deps (headers + toolchain — not shipped in final image)
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    cmake \
    libgl1-mesa-dev \
    libglu1-mesa-dev \
    libxi-dev \
    libxmu-dev \
    libfreetype6-dev \
    tk-dev \
    && rm -rf /var/lib/apt/lists/*

# Create conda environment with pythonOCC
RUN conda create -n cadenv python=3.11 -y && \
    conda install -n cadenv -c conda-forge pythonocc-core=7.9.0 -y && \
    conda clean -afy

# Install Python dependencies into the cadenv
COPY requirements.txt /tmp/requirements.txt
RUN /opt/conda/envs/cadenv/bin/pip install --no-cache-dir -r /tmp/requirements.txt

# ---------------------------------------------------------------------------
# Runtime stage: lean image — no compilers, no -dev headers
# ---------------------------------------------------------------------------
FROM continuumio/miniconda3:latest AS runtime

# Runtime shared libraries required by OCCT / pythonOCC
# libgomp1: OpenMP runtime (required by STEPControl and other OCC modules)
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    libgl1 \
    libglu1-mesa \
    libxi6 \
    libxmu6 \
    libfreetype6 \
    libgomp1 \
    tk \
    && rm -rf /var/lib/apt/lists/*

# Copy the fully-built conda env from builder (no conda solve needed at runtime)
COPY --from=builder /opt/conda/envs/cadenv /opt/conda/envs/cadenv

WORKDIR /app

# Copy application code
COPY app/ ./app/

# Copy database init scripts (reference)
COPY db/ ./db/

# Production defaults
ENV ENVIRONMENT=production

# Expose FastAPI port
EXPOSE 8000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:8000/health || exit 1

# Graceful shutdown: source conda, activate env, exec uvicorn as PID 1
# exec replaces the shell so SIGTERM reaches uvicorn directly (PERF.9)
# --workers 2 enables multi-process serving (PERF.6)
ENTRYPOINT ["/bin/bash", "-c", ". /opt/conda/etc/profile.d/conda.sh && conda activate cadenv && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2 --timeout-graceful-shutdown 30"]
