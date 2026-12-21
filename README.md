<img src="src/app/icon.svg" alt="QuickPoll logo" width="72">

# QuickPoll

> Create a poll in seconds, share the link or the 8-character code, and watch the votes come in.

[![CI](https://github.com/nikhil-amin/quickpoll-app/actions/workflows/ci.yml/badge.svg)](https://github.com/nikhil-amin/quickpoll-app/actions/workflows/ci.yml)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![AWS Lambda](https://img.shields.io/badge/API-AWS%20Lambda-ff9900?logo=awslambda&logoColor=white)](https://aws.amazon.com/lambda/)
[![MongoDB Atlas](https://img.shields.io/badge/DB-MongoDB%20Atlas-47a248?logo=mongodb&logoColor=white)](https://www.mongodb.com/atlas)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Live:** [quickpoll.nikhilamin.com](https://quickpoll.nikhilamin.com)

## Features

- **No sign-up:** anyone with the link or code can vote.
- **One vote per browser:** enforced by the database, even when votes arrive at the same moment.
- **Live results:** the results page refreshes every few seconds while the poll is open.
- **Short codes:** 8 characters with no look-alike letters, typed in any case, or paste the whole link.
- **Poll timer:** open for 1 hour up to 1 month; the server refuses votes after that.
- **Creator controls:** the browser that made a poll can close voting early or delete it.
- **Fair counting:** votes are counted on the server with one atomic update each, and one network
  address can cast at most 50 votes in a poll (so a whole classroom on one Wi-Fi still works).

## How it's built

```
browser ──▶ AWS Amplify Hosting   Next.js 16 site, built as static files (out/)
   │
   └──────▶ API Gateway ──▶ AWS Lambda   Express 5 API (api/)
                                 │
                                 └──▶ MongoDB Atlas (free M0 cluster)
```

| Part | Folder | Stack |
| --- | --- | --- |
| Site | `src/` | Next.js 16 (static export), React 19, Tailwind CSS 4, Chart.js |
| API | `api/` | Node.js 22, Express 5, Mongoose 9, serverless-http |
| AWS setup | `infra/` | AWS CDK (TypeScript): Amplify, Lambda, API Gateway HTTP API |
| Deploy scripts | `deploy/` | `setup.sh`, `deploy.sh`, `status.sh`, `teardown.sh`, `access.sh` |

Hosting costs about $0 to $1 a month at personal-project size. [deploy/README.md](deploy/README.md)
has the full guide.

## API

| Method | Path | What it does |
| --- | --- | --- |
| `POST` | `/api/polls` | Create a poll: `{ title, description, options: [..2-10], expiresInHours }`. Returns the poll and a one-time creator key. |
| `GET` | `/api/polls/:code?voter=<id>` | Read a poll, its results and this browser's vote. |
| `POST` | `/api/polls/:code/votes` | Vote: `{ optionId, voterId }`. |
| `POST` | `/api/polls/:code/close` | Close voting (needs the `X-Creator-Key` header). |
| `DELETE` | `/api/polls/:code` | Delete the poll and its votes (needs `X-Creator-Key`). |
| `GET` | `/api/health` | Health check. |

Polls and their votes are deleted automatically 30 days after the poll ends, which keeps the free
Atlas cluster's 512 MB in check.

## Security

- **Creator key:** a poll's creator gets a random key once; the database keeps only its SHA-256
  hash, and close or delete checks it with a constant-time compare.
- **No stored addresses:** network addresses are kept only as a keyed hash (HMAC with
  `IP_HASH_SECRET`), just enough to cap votes per network.
- **Locked-down API:** Helmet headers, CORS limited to the site's own address, and API Gateway
  throttling (30 requests a second, bursts of 60).
- **Secrets stay out of git:** the Atlas connection string and hash secret live in AWS Systems
  Manager Parameter Store under `/quickpoll/`, read by the Lambda at start-up.

## History

QuickPoll was first built in August 2025 on Next.js 15 and Appwrite. In December 2026 it was
rebuilt on its own API and MongoDB Atlas, because the old setup let any visitor edit or delete
polls and change vote counts, and joining by code never worked.

## Run it on your computer

You need Node.js 22 and a MongoDB: either `docker run -d -p 27017:27017 mongo:8`, or a free Atlas
cluster (its connection string goes in `MONGO_URL`).

```bash
git clone https://github.com/nikhil-amin/quickpoll-app.git
cd quickpoll-app

# API on http://localhost:3001
cd api
cp .env.example .env        # then set IP_HASH_SECRET to a long random string
npm install
npm run dev

# Site on http://localhost:3000, in a second terminal
cd quickpoll-app
cp .env.example .env.local
npm install
npm run dev
```

## Tests

```bash
npm run lint && npm test && npm run build    # site
cd api && npm test                          # API (needs the MongoDB above)
cd infra && npm test                        # AWS setup
bash deploy/test/run-tests.sh               # deploy scripts, against a pretend AWS
```

GitHub Actions runs all of these on every pull request, and every merge to `master` deploys
once the AWS setup is in place.

## Deploy

See [deploy/README.md](deploy/README.md): make a free MongoDB Atlas cluster, run `aws login`, then
`./setup.sh` in `deploy/`.

## License

[MIT](LICENSE)
