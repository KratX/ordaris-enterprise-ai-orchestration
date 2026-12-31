# Ordaris Runtime — Free-Tier Cloud Deployment Dockerfile
# Compatible with Render Free Tier, Koyeb Free Tier, Hugging Face Spaces (Docker), Railway, and Fly.io.

FROM node:22-slim

WORKDIR /app

# Enable pnpm 12 to enforce exact lockfile reproducibility via pnpm-lock.yaml
RUN corepack enable && corepack prepare pnpm@12.31.0 --activate

# Copy package manifests first for layer caching
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml* .npmrc* ./

# Install dependencies strictly from pnpm-lock.yaml
RUN pnpm install --frozen-lockfile

# Copy application source
COPY . .

# Build static Vite frontend (dist/), bundled backend (dist/server.js), and pre-seeded PGlite DB (dist/ordaris-db)
RUN pnpm run build

# Prepare writable local-first PGlite & upload directories for non-root `node` user only
# (keeps compiled server bundle read-only to non-root runtime user)
RUN mkdir -p /app/.local/ordaris-db /app/.local/uploads /app/.local/logs /app/dist/ordaris-db && \
    chown -R node:node /app/.local /app/dist/ordaris-db && \
    chmod -R 755 /app/dist && \
    chmod -R 700 /app/.local /app/dist/ordaris-db

USER node

ENV NODE_ENV=production
ENV SERVE_STATIC=true
ENV PUBLIC_DEMO_SANDBOX=false
ENV DEMO_MODE=false
ENV AI_MODE=demo
ENV DB_DRIVER=pglite
ENV PGLITE_DATA_DIR=/app/dist/ordaris-db
ENV UPLOAD_DIR=/app/.local/uploads
ENV NODE_OPTIONS="--expose-gc --max-old-space-size=384"
ENV PORT=3000

EXPOSE 3000

# Generate a unique 256-bit CSPRNG AUTH_SECRET at container startup if none was injected via -e AUTH_SECRET=...
CMD ["sh", "-c", "export AUTH_SECRET=${AUTH_SECRET:-$(node -e \"process.stdout.write(require('crypto').randomBytes(32).toString('hex'))\")} && exec node --liftoff-only --no-wasm-tier-up --expose-gc --max-old-space-size=192 --max-semi-space-size=8 dist/server.js"]
