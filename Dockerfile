# Runtime image for the TEAMOMF Orders Service.
#
# The service has no build step -- it is plain CommonJS running on Node 22 --
# so this is a single stage that installs production dependencies and copies
# the source.
FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

# Copy manifests first so the dependency layer is cached independently of
# source changes.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# openapi.yaml is copied because the service serves it at GET /openapi.yaml.
COPY src ./src
COPY openapi.yaml ./openapi.yaml

# node:alpine ships a non-root "node" user; run as it rather than root.
USER node

EXPOSE 4000

# The service has no downstream dependencies, so a successful /health response
# is a sufficient container health signal.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/server.js"]
