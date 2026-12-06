# Kakawet API image
FROM node:24-alpine
WORKDIR /app

# Install dependencies first (better layer caching). The Prisma schema is needed
# because `npm ci` runs `prisma generate` (postinstall).
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
ARG DATABASE_URL=postgresql://build:build@localhost:5432/build
RUN DATABASE_URL=$DATABASE_URL npm ci

COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

ENV NODE_ENV=production
EXPOSE 3000
# Apply pending migrations, then start the server (the scheduler starts with it).
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
