# How a web host (Railway) builds and runs the game
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production HOSTED=1
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY server ./server
COPY shared ./shared
COPY models ./models
COPY public ./public
USER node
CMD ["node", "server/server.js"]
