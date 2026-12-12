# Stage 1: Build frontend static bundle
FROM node:20-alpine AS client-builder
WORKDIR /app

COPY package.json package-lock.json* ./
COPY shared ./shared
COPY client/package.json client/package-lock.json ./client/
RUN npm --prefix client ci

ARG VITE_API_URL=/api/v1
ENV VITE_API_URL=$VITE_API_URL
COPY client ./client
RUN npm --prefix client run build

# Stage 2: Production API (+ optional static client)
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5000

COPY package.json ./
COPY shared ./shared
COPY server/package.json server/package-lock.json ./server/
RUN npm --prefix server ci --omit=dev && npm cache clean --force

COPY server/src ./server/src
COPY scripts ./scripts
COPY --from=client-builder /app/client/dist ./client/dist

RUN chown -R node:node /app
USER node

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/src/index.js"]
