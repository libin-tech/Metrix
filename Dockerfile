FROM node:26-bookworm-slim AS build
WORKDIR /app
RUN npm install -g pnpm@11.1.3
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY tsconfig.json tsconfig.web.json ./
COPY server server
COPY shared shared
COPY tests tests
COPY index.html vite.config.ts ./
COPY public public
COPY src src
RUN pnpm check && pnpm test && pnpm build
RUN mkdir /app/runtime && cp package.json pnpm-lock.yaml /app/runtime/ && cd /app/runtime && pnpm install --prod --offline --frozen-lockfile --ignore-scripts

FROM node:26-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 DATA_DIR=/app/data TZ=Asia/Shanghai
RUN mkdir /app/data && chown node:node /app/data
COPY --from=build /app/dist/server ./dist/server
COPY --from=build /app/dist/shared ./dist/shared
COPY --from=build /app/dist/web ./dist/web
COPY --from=build /app/package.json ./
COPY --from=build /app/runtime/node_modules ./node_modules
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=4s --start-period=5s CMD node -e "fetch('http://127.0.0.1:8080/ready').then(r=>process.exit(r.ok?0:1))"
CMD ["node","dist/server/main.js"]
