# Multi-stage Docker build for ForgeCadNeo Geometry Engine
# Base: Conda environment with pythonOCC (OCCT requires complex dependencies)

FROM continuumio/miniconda3:latest AS base

# Install system dependencies for OCCT
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    cmake \
    curl \
    libgl1-mesa-dev \
    libglu1-mesa-dev \
    libxi-dev \
    libxmu-dev \
    libfreetype6-dev \
    tk-dev \
    && rm -rf /var/lib/apt/lists/*

# Create conda environment with pythonOCC
RUN conda create -n cadenv python=3.11 -y && \
    conda install -n cadenv -c conda-forge pythonocc-core=7.7.2 -y && \
    conda clean -afy

# Activate environment
SHELL ["conda", "run", "-n", "cadenv", "/bin/bash", "-c"]

# Set working directory
WORKDIR /app

# Copy requirements and install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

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

# Run FastAPI with uvicorn
CMD ["conda", "run", "--no-capture-output", "-n", "cadenv", \
     "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
