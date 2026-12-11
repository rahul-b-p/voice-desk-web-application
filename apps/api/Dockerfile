FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json ./
COPY apps/api/package.json ./apps/api/
RUN npm install --workspace=apps/api --include-workspace-root=false || npm install --prefix apps/api

COPY apps/api ./apps/api
RUN npm --prefix apps/api run build

FROM node:20-alpine AS runner
WORKDIR /app
RUN apk add --no-cache ffmpeg

ENV NODE_ENV=production
COPY --from=builder /app/apps/api/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/dist ./dist

EXPOSE 4000
CMD ["node", "dist/main.js"]
