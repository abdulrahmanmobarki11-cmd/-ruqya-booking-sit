# صورة تشغيل المنصة على أي خادم (Node 22 + Next.js).
# التشغيل الكامل (مع قاعدة البيانات وHTTPS والمهام الدورية والنسخ الاحتياطي): انظر DEPLOY.md
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 UPLOADS_DIR=/app/storage/uploads
# نُبقي أدوات التطوير (tsx) لتشغيل ترحيل قاعدة البيانات وإنشاء حساب المنسق داخل الحاوية
COPY --from=build --chown=node:node /app ./
RUN mkdir -p /app/storage/uploads && chown -R node:node /app/storage
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# ترحيل قاعدة البيانات (آمن للتكرار) ثم تشغيل الموقع
CMD ["sh", "-c", "npm run db:migrate && exec npx next start -p ${PORT:-3000} -H 0.0.0.0"]
