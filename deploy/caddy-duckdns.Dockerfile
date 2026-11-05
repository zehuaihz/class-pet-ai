#syntax=docker/dockerfile:1

# 带 duckdns 插件的 Caddy：用于 DuckDNS DNS-01 自动签发/续期 HTTPS 证书。
# 国内服务器可构建：Go 依赖走 goproxy.cn，基础镜像走配置好的镜像加速源。
FROM golang:1.23-alpine AS builder

ENV CGO_ENABLED=0
# goproxy.cn 在前，失效时回退直连
ENV GOPROXY=https://goproxy.cn,direct

RUN apk add --no-cache git \
    && go install github.com/caddyserver/xcaddy/cmd/xcaddy@v0.4.2 \
    && xcaddy build v2.8.4 \
        --with github.com/caddy-dns/duckdns@v0.3.0 \
        --output /caddy

FROM alpine:3.20

COPY --from=builder /caddy /usr/bin/caddy

# ACME/TLS 必需的根证书
RUN apk add --no-cache ca-certificates

ENV XDG_CONFIG_HOME=/config XDG_DATA_HOME=/data

EXPOSE 80 443

ENTRYPOINT ["caddy"]
CMD ["run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
