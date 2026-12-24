ARG NODE_VERSION=26.15

FROM node:${NODE_VERSION}-alpine

# Use production node environment by default.
ENV NODE_ENV=production

WORKDIR /app

RUN apk add --no-cache python3 make g++

# Download dependencies as a separate step to take advantage of Docker's caching.
# Leverage a cache mount to /root/.npm to speed up subsequent builds.
# Leverage a bind mounts to package.json and package-lock.json to avoid having to copy them into this layer.
RUN --mount=type=bind,source=package.json,target=package.json \
  --mount=type=bind,source=package-lock.json,target=package-lock.json \
  --mount=type=cache,target=/root/.npm \
  npm ci --omit=dev

# Keep the cache outside the app folder, where the non-root user can write.
RUN mkdir /data && chown node:node /data
ENV CACHE_URI=sqlite:///data/cache.sqlite

# Run the application as a non-root user.
USER node

# Copy the rest of the source files into the image.
COPY . .

# Start the bot.
CMD ["node", "index.js"]