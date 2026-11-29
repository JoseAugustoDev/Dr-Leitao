FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY servidor ./servidor
COPY incremento ./incremento
ENV NODE_ENV=production PORT=3000
USER node
EXPOSE 3000
CMD ["node", "servidor/index.js"]
