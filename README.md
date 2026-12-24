[![codecov](https://codecov.io/github/williamxb/vesbot/branch/main/graph/badge.svg?token=3FY62BRAD7)](https://codecov.io/github/williamxb/vesbot)
[![Run tests](https://github.com/williamxb/vesbot/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/williamxb/vesbot/actions/workflows/test.yml)
[![Docker](https://github.com/williamxb/vesbot/actions/workflows/docker-publish.yml/badge.svg?branch=main)](https://github.com/williamxb/vesbot/actions/workflows/docker-publish.yml)

# 🚗 vesbot | Vehicle Enquiry Bot for Discord
A Discord bot for checking UK vehicle details; MOT history, tax status, mileage, and more.

  - Make, model, and spec/description
  - Date of last V5C issue
  - MOT history, with defects, retests and gaps between tests
  - Mileage chart and last recorded mileage
  - Tax and MOT status and expiry
  - Tax cost if calculable
  - LEZ compliance estimate if calculable

## Usage
### Discord command:
`/reg <registration>` - Look up registration. Works in servers and DMs, once every 5 seconds per person.

![The /reg card for a made-up car: an overview with warnings first, an expanding MOT history, and a mileage chart](./example.png "Example output")

_Mock-up with a made-up vehicle._

## Prerequisites
 - Node.js v26, npm
 - [Discord App](https://discord.com/developers/docs/quick-start/getting-started)
 - Environment variables set up - see [Configuration](#configuration)
 - (Optional) Docker for containerised deployment

## Configuration
Copy `.env.example` to `.env` and fill in the values. Only the two Discord app values are required. Any data source without its variables is skipped, and its details are left out of the reply.

| Variables | Needed for |
| --- | --- |
| `DISCORD_APP_ID`, `DISCORD_APP_TOKEN` | **Required.** Running the bot |
| `VES_API_KEY` | Tax, MOT status, colour and V5C date, from the [DVLA Vehicle Enquiry Service API](https://developer-portal.driver-vehicle-licensing.api.gov.uk/apis/vehicle-enquiry-service/vehicle-enquiry-service-description.html) |
| `MOT_CLIENT_ID`, `MOT_CLIENT_SECRET`, `MOT_API_KEY`, `MOT_CLIENT_SCOPE_URL`, `MOT_CLIENT_AUTHORITY` | MOT history and mileage, from the [DVSA MOT history API](https://documentation.history.mot.api.gov.uk/). DVSA [closed new registrations](https://documentation.history.mot.api.gov.uk/mot-history-api/register) as of December 2026 |
| `VIN_URL`, `VIN_AUTH_URL`, `VIN_USERNAME`, `VIN_PASSWORD` | VIN lookup |
| `DISCORD_NOTIFICATION_WEBHOOK_URL` | Alerts in a Discord channel when a data source fails |
| `CACHE_ENABLED` | Set to `true` to cache results that rarely change. DVLA and MOT results are never cached |
| `CACHE_URI`, `CACHE_TTL_DAYS` | Where the cache is kept, and for how many days (default 30) |
| `LOG_LEVEL` | How much is logged, such as `debug` or `warn` |

## Installation

### Node.js
```bash
# Clone repo
git clone https://github.com/williamxb/vesbot.git
cd vesbot

# Install dependencies
npm i

# Create .env, then fill in the values
cp .env.example .env

# Register /reg with Discord (first run, and whenever the command changes)
node deploy-commands.js

# Start the bot
node .

# Optional: use Nodemon to watch for file changes
npx nodemon .
```

## Deployment
### GitHub Container Registry
Images are built and published to GHCR:

Docker:
```bash
# Pull container
docker pull ghcr.io/williamxb/vesbot:main

# Register /reg with Discord (first run, and whenever the command changes)
docker run --rm --env-file .env ghcr.io/williamxb/vesbot:main node deploy-commands.js

# Run container
docker run -d \
  --name vesbot \
  --env-file .env \
  -v vesbot-data:/data \
  --restart unless-stopped \
  ghcr.io/williamxb/vesbot:main
```

Docker Compose:
```yaml
# docker-compose.yml

services:
  vesbot:
    image: ghcr.io/williamxb/vesbot:main
    container_name: vesbot
    environment:
      CACHE_URI: ${CACHE_URI:-sqlite:///data/cache.sqlite}
    env_file: .env
    volumes:
      - vesbot-data:/data
    restart: unless-stopped

volumes:
  vesbot-data:
```

```bash
# Register /reg with Discord (first run, and whenever the command changes)
docker compose run --rm vesbot node deploy-commands.js

# Start the bot
docker compose up -d
```

## Development
```bash
npm test
npm run lint
```

## License
[MIT](./LICENSE)
