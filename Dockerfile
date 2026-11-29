# Multi-stage production Dockerfile for Google Cloud Run / Cloud Build
# Pure Firebase Auth + Cloud Firestore runtime (zero SQL secrets required)
FROM node:22-slim AS builder

WORKDIR /app

# Install dependencies (works whether package-lock.json is in sync or updated)
COPY package.json package-lock.json* ./
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund

# Copy application source
COPY . .

# Optional build-time Firebase client config overrides (public client identifiers only)
ARG VITE_APP_OWNER_EMAIL=""
ARG VITE_FIREBASE_API_KEY=""
ARG VITE_FIREBASE_AUTH_DOMAIN=""
ARG VITE_FIREBASE_PROJECT_ID=""
ARG VITE_FIREBASE_DATABASE_ID=""
ARG VITE_FIREBASE_STORAGE_BUCKET=""
ARG VITE_FIREBASE_MESSAGING_SENDER_ID=""
ARG VITE_FIREBASE_APP_ID=""

ENV VITE_APP_OWNER_EMAIL=${VITE_APP_OWNER_EMAIL} \
    VITE_FIREBASE_API_KEY=${VITE_FIREBASE_API_KEY} \
    VITE_FIREBASE_AUTH_DOMAIN=${VITE_FIREBASE_AUTH_DOMAIN} \
    VITE_FIREBASE_PROJECT_ID=${VITE_FIREBASE_PROJECT_ID} \
    VITE_FIREBASE_DATABASE_ID=${VITE_FIREBASE_DATABASE_ID} \
    VITE_FIREBASE_STORAGE_BUCKET=${VITE_FIREBASE_STORAGE_BUCKET} \
    VITE_FIREBASE_MESSAGING_SENDER_ID=${VITE_FIREBASE_MESSAGING_SENDER_ID} \
    VITE_FIREBASE_APP_ID=${VITE_FIREBASE_APP_ID}

# Build Vite frontend (dist/) and bundle Express static server (dist/server.cjs)
RUN npm run build

# Production runtime image
FROM node:22-slim AS runner

WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080

# Install production runtime dependencies only
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev --no-audit --no-fund || npm install --omit=dev --no-audit --no-fund

# Copy built frontend assets and bundled Express server
COPY --from=builder --chown=node:node /app/dist ./dist

# Run as non-root user
USER node

EXPOSE 8080

CMD ["node", "dist/server.cjs"]
