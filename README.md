# LedgerLock

## Run locally with Docker

Install Docker with the Compose plugin and make sure Docker is running. Set `JWT_SECRET` in the repo's `.env` file. If you don't have a `.env` file yet, this command creates one with a random secret. It refuses to overwrite an existing file.

```sh
(set -C; printf 'JWT_SECRET=%s\n' "$(openssl rand -hex 32)" > .env)
```

Start the API and MongoDB, then check that the API responds.

```sh
docker compose up --build --wait
curl --fail http://localhost:3000/
```

Compose initializes a single-node MongoDB replica set because transfers use multi-document transactions. The API listens on localhost, and MongoDB is reachable only within the Compose network. Compose supplies its own `MONGO_URI` for the local database. Set `LEDGERLOCK_PORT` in `.env` if port `3000` is in use.

To send emails from the local API, set `EMAIL_USER`, `CLIENT_ID`, `CLIENT_SECRET`, and `REFRESH_TOKEN` in `.env`. Without these credentials the API can still run, but email delivery fails and the mailer logs the error.

Run `docker compose down` to stop the stack and keep the database volume. This Compose setup is intended for local development.
