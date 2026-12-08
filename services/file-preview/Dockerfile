# syntax=docker/dockerfile:1.7
FROM scratch AS libredwg-source
ADD --checksum=sha256:0be320387464f1ef272cd0fdfe89ef3cebe2f9e01de53371a98e4baf6e7784ac https://ftp.gnu.org/gnu/libredwg/libredwg-0.15.tar.xz /libredwg-0.15.tar.xz

FROM debian:bookworm-slim AS dwg-builder
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates gcc libc6-dev make pkg-config python3 xz-utils \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY --from=libredwg-source /libredwg-0.15.tar.xz ./
RUN printf '%s  %s\n' 0be320387464f1ef272cd0fdfe89ef3cebe2f9e01de53371a98e4baf6e7784ac libredwg-0.15.tar.xz | sha256sum --check \
    && tar -xf libredwg-0.15.tar.xz \
    && cd libredwg-0.15 \
    && ./configure --disable-bindings --disable-docs --disable-shared CFLAGS='-O1 -g0' \
    && make -j2 -C src \
    && make -j2 -C programs dwg2dxf \
    && strip programs/dwg2dxf

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends     libreoffice-writer-nogui libreoffice-calc-nogui libreoffice-impress-nogui fonts-noto-cjk python3     && rm -rf /var/lib/apt/lists/*     && mkdir -p /run/swhi-preview     && chown 10001:10001 /run/swhi-preview
WORKDIR /app
COPY server.mjs worksheet.py ./
COPY --from=dwg-builder /build/libredwg-0.15/programs/dwg2dxf /usr/local/bin/dwg2dxf
COPY --from=dwg-builder /build/libredwg-0.15.tar.xz /usr/share/doc/libredwg/source.tar.xz
COPY --from=dwg-builder /build/libredwg-0.15/COPYING /usr/share/doc/libredwg/COPYING
ENV HOME=/tmp
USER 10001:10001
CMD ["node", "server.mjs"]
