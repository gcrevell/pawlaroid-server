FROM node:26.14.0-alpine AS web
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci
COPY web/ web/
RUN npm run build

FROM node:26.14.0-alpine
WORKDIR /app
ENV PAWLAROID_CONFIG_DIR=/config
COPY package.json ./
COPY server/ server/
COPY --from=web /app/dist/web dist/web
RUN mkdir /config && chown node:node /config
ARG PAWLAROID_VERSION
ENV PAWLAROID_VERSION=$PAWLAROID_VERSION
USER node
EXPOSE 7875
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["node", "server/healthcheck.ts"]
CMD ["node", "server/index.ts"]
