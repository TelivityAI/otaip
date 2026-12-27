# Production static build for OTAIP Platform UI
# Build from the repository root:
#   docker build -f examples/platform-ui/Dockerfile -t otaip-platform-ui .

FROM node:22-alpine AS build
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@10.33.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY examples/platform-ui/package.json examples/platform-ui/package.json
RUN pnpm install --filter @otaip/platform-ui --frozen-lockfile --ignore-scripts

COPY examples/platform-ui examples/platform-ui
RUN pnpm --filter @otaip/platform-ui run build

FROM nginx:1.27-alpine AS runtime
COPY examples/platform-ui/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/examples/platform-ui/dist /usr/share/nginx/html

ENV PORT=8080
ENV OTA_SERVER_URL=http://127.0.0.1:3000

EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
