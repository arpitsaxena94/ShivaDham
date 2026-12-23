# Build-time dependency stage: vendor a pinned Three.js release into the final image.
FROM node:22-alpine AS three-assets
WORKDIR /tmp/three-build
RUN npm pack three@0.160.0 --silent \
 && tar -xzf three-0.160.0.tgz \
 && test -s package/build/three.module.js \
 && test -s package/examples/jsm/controls/OrbitControls.js \
 && sed -i "s|from 'three'|from '../../../build/three.module.js'|" package/examples/jsm/controls/OrbitControls.js \
 && ! grep -q "from 'three'" package/examples/jsm/controls/OrbitControls.js

# Runtime stage: static PWA served by Nginx on Render's default web-service port.
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html /usr/share/nginx/html/index.html
COPY manifest.webmanifest /usr/share/nginx/html/manifest.webmanifest
COPY sw.js /usr/share/nginx/html/sw.js
COPY offline.html /usr/share/nginx/html/offline.html
COPY icons/ /usr/share/nginx/html/icons/
COPY --from=three-assets /tmp/three-build/package/build/ /usr/share/nginx/html/vendor/three/build/
COPY --from=three-assets /tmp/three-build/package/examples/jsm/controls/OrbitControls.js /usr/share/nginx/html/vendor/three/examples/jsm/controls/OrbitControls.js
COPY --from=three-assets /tmp/three-build/package/LICENSE /usr/share/nginx/html/vendor/three/LICENSE
EXPOSE 10000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:10000/healthz || exit 1
