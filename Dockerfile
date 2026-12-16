FROM node:22-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Ensure static assets are copied into public/assets before Vite build
RUN mkdir -p public && rm -rf public/assets && cp -r assets public/assets && npm run build

ENV NODE_ENV=production
ENV PORT=3001

EXPOSE 3001

CMD ["npm", "start"]

