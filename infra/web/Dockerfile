# Unified static frontend + reverse-proxy gateway for SWHI System (`swhi-web`).
# Serves pre-built static releases mounted read-only at /srv/swhi/<app>/current
# (with /srv/swhi/<app>/shared-assets fallback) and proxies /api/ + /health/ via
# Docker embedded DNS (127.0.0.11). Contains zero frontend build artifacts.
FROM nginxinc/nginx-unprivileged:1.27-alpine

RUN rm -f /etc/nginx/conf.d/default.conf

COPY nginx.conf /etc/nginx/nginx.conf
COPY snippets/ /etc/nginx/snippets/
COPY conf.d/ /etc/nginx/templates/
COPY --chmod=0755 15-normalize-env.envsh /docker-entrypoint.d/15-normalize-env.envsh

ENV NGINX_ENVSUBST_FILTER='^(CSP_FRAME_SRC_ORIGINS_[1-8]|SYSTEM_PUBLIC_ORIGIN|FACTORY_API_UPSTREAM)$' \
    CSP_FRAME_SRC_ORIGINS_1='' \
    CSP_FRAME_SRC_ORIGINS_2='' \
    CSP_FRAME_SRC_ORIGINS_3='' \
    CSP_FRAME_SRC_ORIGINS_4='' \
    CSP_FRAME_SRC_ORIGINS_5='' \
    CSP_FRAME_SRC_ORIGINS_6='' \
    CSP_FRAME_SRC_ORIGINS_7='' \
    CSP_FRAME_SRC_ORIGINS_8='' \
    SYSTEM_PUBLIC_ORIGIN="'none'" \
    FACTORY_API_UPSTREAM='factory-api:3004'

EXPOSE 8080 8082 8083 8085 8086 8087 8088

HEALTHCHECK --interval=5s --timeout=3s --start-period=5s --retries=10 \
  CMD ["sh", "-c", "wget -q -O /dev/null http://127.0.0.1:8080/__web_health || exit 1"]
