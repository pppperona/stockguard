# Фронтенд StockGuard: сборка Vite → статические файлы в nginx.
# nginx отдаёт сайт и проксирует /api/* в сервис backend (см. nginx.conf).
#
# Контекст сборки — КОРЕНЬ репозитория (как у backend), потому что
# фронтенд использует общий data/products.json:
#   docker build -f frontend/Dockerfile -t stockguard-frontend .

# ---------- 1. Сборка ----------
FROM node:24-alpine AS build
WORKDIR /src/frontend

# Зависимости отдельным слоем — кэшируются, пока не меняется package-lock.json
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund

# Исходники (node_modules хоста не копируем — см. Dockerfile.dockerignore)
COPY frontend/ ./
COPY data/ /src/data/

# Режим настоящего backend. Кнопка сброса демо — только если backend запущен с DEMO_MODE=1.
# Базовый путь API — /api по умолчанию (nginx проксирует его в backend).
ARG VITE_API_MODE=http
ARG VITE_DEMO_RESET=0
ENV VITE_API_MODE=$VITE_API_MODE \
    VITE_DEMO_RESET=$VITE_DEMO_RESET
RUN npm run build

# ---------- 2. Раздача ----------
FROM nginx:1.27-alpine
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/frontend/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --retries=3 CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
