FROM node:20 AS builder

WORKDIR /app

COPY package*.json ./
RUN npm install --no-package-lock

COPY tsconfig*.json nest-cli.json ./
COPY prisma/ ./prisma/
RUN npx prisma generate

COPY src/ ./src/
RUN npm run build

# ── Production image ──────────────────────────────────────────
FROM node:20

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends tini libcairo2 libpango-1.0-0 libpangocairo-1.0-0 libgdk-pixbuf2.0-0 libffi-dev shared-mime-info && \
    apt-get clean && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm install --omit=dev --no-package-lock && npm cache clean --force

COPY prisma/ ./prisma/
RUN npx prisma generate

COPY --from=builder /app/dist ./dist

EXPOSE 3001

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/src/main"]
