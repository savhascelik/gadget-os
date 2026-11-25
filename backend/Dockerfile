FROM node:24-slim AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

RUN npm ci --workspace=backend --include-workspace-root=false

COPY backend ./backend
RUN npm run build --workspace=backend

FROM node:24-slim AS runner
WORKDIR /app/backend
ENV NODE_ENV=production
ENV PORT=8787
ENV SQLITE_DB_PATH=/app/data/gadgetos.db

RUN mkdir -p /app/data

COPY --from=builder /app/node_modules /app/node_modules
COPY --from=builder /app/backend/package.json ./package.json
COPY --from=builder /app/backend/dist ./dist

VOLUME ["/app/data"]
EXPOSE 8787

CMD ["node", "dist/index.js"]
