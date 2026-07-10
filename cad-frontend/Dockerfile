# Multi-stage build for ForgeCadNeo frontend
# Stage 1: Build the Vite/React app
# Stage 2: Serve with Nginx (also proxies /api to backend)

# --- Build stage ---
FROM node:20-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

ARG VITE_API_BASE_URL=""
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}

# PostHog — baked into the bundle at build time (Vite). Empty key = analytics off.
ARG VITE_POSTHOG_KEY=""
ENV VITE_POSTHOG_KEY=${VITE_POSTHOG_KEY}

ARG VITE_POSTHOG_HOST="https://eu.i.posthog.com"
ENV VITE_POSTHOG_HOST=${VITE_POSTHOG_HOST}

COPY . .
RUN npm run build

# Pre-compress all static assets with gzip for nginx gzip_static
RUN apk add --no-cache gzip && \
    find /app/dist -type f \( -name "*.js" -o -name "*.css" -o -name "*.html" -o -name "*.svg" -o -name "*.json" -o -name "*.wasm" \) \
    -exec gzip -9 -k {} \;

# Pre-compress with brotli for nginx brotli_static (quality 9: good build-time/ratio trade-off;
# use -q 11 in CI if build time is not a concern for ~5% extra savings on the big WASM asset)
RUN apk add --no-cache brotli && \
    find /app/dist -type f \( -name "*.js" -o -name "*.css" -o -name "*.wasm" -o -name "*.svg" \) \
    -exec brotli -9 -k {} \;

# --- Serve stage ---
# fholzer/nginx-brotli: nginx 1.30.2 with ngx_brotli statically compiled in.
# Official nginx:alpine (nginx.org build) has no brotli module; Alpine's community
# nginx-mod-http-brotli targets Alpine's own nginx, not nginx.org's — version mismatch.
# fholzer/nginx-brotli is the simplest correct option: drop-in replacement for nginx:alpine.
FROM fholzer/nginx-brotli:latest

# Remove default nginx config
RUN rm /etc/nginx/conf.d/default.conf

# Copy custom nginx config
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy built frontend from build stage (includes .gz files)
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

# fholzer/nginx-brotli sets ENTRYPOINT ["nginx"], so CMD passes only the flags
CMD ["-g", "daemon off;"]
