# Le site statique, servi en local comme sur Render.
FROM node:22-alpine AS build
WORKDIR /site
COPY front/package*.json ./
RUN npm ci
COPY front .
RUN npm run build

FROM nginx:alpine
COPY local/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /site/dist /site
