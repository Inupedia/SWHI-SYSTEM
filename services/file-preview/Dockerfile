FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends     libreoffice-writer-nogui libreoffice-calc-nogui libreoffice-impress-nogui fonts-noto-cjk     && rm -rf /var/lib/apt/lists/*     && mkdir -p /run/swhi-preview     && chown 10001:10001 /run/swhi-preview
WORKDIR /app
COPY server.mjs ./
ENV HOME=/tmp
USER 10001:10001
CMD ["node", "server.mjs"]
