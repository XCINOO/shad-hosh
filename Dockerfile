FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV VITE_BACKEND_MODE=api VITE_API_BASE_URL=/api BASE_PATH=/
RUN npm run build

FROM nginx:1.27-alpine
COPY deploy/security-headers.conf /etc/nginx/snippets/security-headers.conf
# The nginx image substitutes ${BACKEND_URL} into this template at startup.
COPY deploy/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
# No trailing slash.
ENV BACKEND_URL=http://backend:8787
EXPOSE 80
