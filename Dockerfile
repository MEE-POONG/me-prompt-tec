FROM node:22-alpine AS base
WORKDIR /app
RUN apk add --no-cache openssl

FROM base AS deps
COPY package.json package-lock.json .npmrc ./
RUN npm ci

FROM base AS builder
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Prisma's config requires a URL to generate the client. Generation is offline.
RUN DATABASE_URL=mongodb://127.0.0.1:27017/build npm exec -- prisma generate
RUN npm run build

FROM base AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=20011 \
    HOSTNAME=0.0.0.0

COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder /app/src/generated/prisma ./src/generated/prisma
RUN mkdir -p .next/cache && chown node:node .next/cache

USER node
EXPOSE 20011

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/api/health', { redirect: 'error', signal: AbortSignal.timeout(4000) }).then(response => { if (response.status !== 200) process.exitCode = 1 }).catch(() => { process.exitCode = 1 })"]

CMD ["node", "server.js"]
