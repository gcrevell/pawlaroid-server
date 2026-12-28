FROM node:26.15.1-alpine AS web
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci
COPY web/ web/
RUN npm run build

FROM node:26.15.1-alpine
WORKDIR /app
ENV PAWLAROID_CONFIG_DIR=/config
ENV PAWLAROID_PHOTOS_DIR=/photos
COPY package.json ./
# The server's only dependency. The others are built into dist/web.
COPY --from=web /app/node_modules/@xmldom node_modules/@xmldom
COPY server/ server/
COPY --from=web /app/dist/web dist/web
RUN mkdir /config /photos && chown node:node /config /photos
ARG PAWLAROID_VERSION
ENV PAWLAROID_VERSION=$PAWLAROID_VERSION
USER node
EXPOSE 7875
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["node", "server/healthcheck.ts"]
CMD ["node", "server/index.ts"]
