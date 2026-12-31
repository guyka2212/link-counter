FROM node:22-slim
WORKDIR /app
COPY . .
ENV DB_PATH=/data/links.db
VOLUME /data
EXPOSE 3000
CMD ["npm", "start"]
