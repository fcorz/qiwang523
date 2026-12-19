FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY src ./src
COPY tests ./tests
COPY server ./server
COPY public ./public
COPY tsconfig.json index.html ./
RUN npm run build

FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY --from=builder /app/build ./build
COPY --from=builder /app/dist ./dist
USER node
ENV HOST=0.0.0.0 PORT=8523
EXPOSE 8523
CMD ["node","build/server.mjs"]
