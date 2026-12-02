FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    PORT=4173 \
    HOST=0.0.0.0 \
    DATA_DIR=/data \
    DOWNLOAD_DIR=/downloads \
    FFMPEG_PATH=/usr/bin/ffmpeg \
    FFPROBE_PATH=/usr/bin/ffprobe \
    TZ=Asia/Shanghai

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates ffmpeg \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /data /downloads

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force

COPY src/native/ ./src/native/
COPY server/ ./server/
COPY scripts/start-web.cjs ./scripts/start-web.cjs

EXPOSE 4173
CMD ["node", "scripts/start-web.cjs"]
