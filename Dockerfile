# How a web host (Railway) builds and runs the game
FROM node:22-slim
WORKDIR /app
# SITE: the one address search engines and log-ins should use; its www. twin is sent there
ENV NODE_ENV=production HOSTED=1 SITE=https://takepole.tech
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY server ./server
COPY shared ./shared
COPY models ./models
COPY public ./public
USER node
CMD ["node", "server/server.js"]
