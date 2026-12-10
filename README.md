# LedgerLock

LedgerLock is a full-stack demo of a bank account ledger. Register or sign in, create accounts, view their balances, and transfer INR between accounts using the recipient's account ID. The app operates on demo balances recorded in MongoDB.

**Stack:** React, React Router, Tailwind CSS, and Vite on the frontend. Node.js, Express, Mongoose, MongoDB, and Redis on the backend. Docker Compose runs the backend and its dependencies locally.

**Live demo** · [LedgerLock frontend on Vercel](https://ledger-lock-five.vercel.app/login) · [Express API on Render](https://ledgerlock-d5mj.onrender.com/)

## How it works

- **Sign-in and sign-out.** Passwords are hashed with bcrypt. Registration and login return a JWT valid for three days. The frontend uses it as a Bearer token and keeps it in session storage so the same tab stays signed in after a refresh. Signing out revokes the token in MongoDB and clears the browser session.
- **Login rate limiting.** Redis counts requests per IP in a 60-second window. A Lua script increments the counter and sets its expiry atomically. The first five attempts reach the login handler. Further attempts get `429 Too Many Requests` with a `Retry-After` header until the window expires.
- **Accounts and balances.** Each account belongs to a user. New accounts start at ₹0. The API calculates a balance by subtracting ledger debits from credits.
- **Transfers.** The API checks sender ownership, account status, currency, and available funds. A MongoDB transaction records the transfer, debit, and credit together. A write to the account documents makes concurrent transfers retry against a fresh snapshot, so two requests cannot spend the same balance. Reusing the same idempotency key with the same completed transfer returns the original result.
- **Email.** Nodemailer can send welcome emails and transfer receipts through Gmail OAuth2 when configured.

## Run locally

You need Git, Docker with Docker Compose, and Node.js 24 with npm. Node.js is for the frontend on your machine. Docker supplies the backend runtime.

### 1. Start the API, MongoDB, and Redis

```sh
git clone https://github.com/yusufdhansay/LedgerLock.git
cd LedgerLock

# Run this once if you haven't created a root .env file.
(set -C; printf 'JWT_SECRET=%s\n' "$(openssl rand -hex 32)" > .env)

docker compose up --build --wait
curl --fail http://127.0.0.1:3000/
```

If `.env` already exists, set `JWT_SECRET` in that file and skip the generation command. Keep the secret out of Git. The health check URL returns `LedgerLock is up and running`.

Compose initializes a single-node MongoDB replica set because the transfer flow needs multi-document transactions. MongoDB and Redis are reachable inside the Compose network. MongoDB data persists in a named volume when you stop the stack with `docker compose down`.

### 2. Start the frontend

Open a second terminal in the repo root:

```sh
cd frontend
npm ci
LEDGERLOCK_API_URL=http://127.0.0.1:3000 npm run dev
```

Open the URL Vite prints, usually [http://localhost:5173](http://localhost:5173). The environment variable sends the frontend's `/api` requests to your local Docker API. Without it, Vite uses the Render backend, so requests would affect the hosted database. If you change the Compose host port with `LEDGERLOCK_PORT`, match that port in `LEDGERLOCK_API_URL`.

### 3. Try a transfer

1. Register a test user in the local frontend and create two accounts.
2. Copy the ID of the account you want to fund. A fresh database has no funded accounts, so use the local funding command below.
3. In **Transfer funds**, select the funded account, paste the other account's ID, and send ₹10.
4. Check that the sender shows ₹90 and the recipient shows ₹10. Try an amount above the remaining balance to see the insufficient-funds response.

<details>
<summary>Fund a local test account with ₹100</summary>

Run this from the repo root while the local Compose stack is running. It creates a test-only system user and treasury account inside the local database, then calls the protected initial-funds endpoint.

```sh
ACCOUNT_ID='paste-your-local-account-id-here'
docker compose exec -T api node - "$ACCOUNT_ID" <<'NODE'
const { randomUUID } = require('node:crypto')
const mongoose = require('mongoose')
const jwt = require('jsonwebtoken')
const User = require('./src/models/user.model')
const Account = require('./src/models/account.model')

async function fundAccount() {
    await mongoose.connect(process.env.MONGO_URI)
    const toAccount = process.argv[2]
    if (!mongoose.isObjectIdOrHexString(toAccount) || !(await Account.exists({ _id: toAccount }))) {
        throw new Error('Copy a valid account ID from your local LedgerLock frontend.')
    }

    const user = await User.create({
        name: 'Local demo treasury',
        email: `treasury-${randomUUID()}@example.invalid`,
        password: randomUUID(),
        systemUser: true,
    })
    await Account.create({ user: user._id })
    const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: '5m' })
    const response = await fetch('http://127.0.0.1:3000/api/transactions/system/initial-funds', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ toAccount, amount: 100, idempotencyKey: randomUUID() }),
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.message)
    console.log('Added ₹100 to the local test account. Refresh My Accounts to see the balance.')
}

fundAccount()
    .catch((error) => {
        console.error(error.message)
        process.exitCode = 1
    })
    .finally(() => mongoose.disconnect())
NODE
```

</details>

## API reference

Send JSON for requests with a body. For protected routes, send the JWT returned by registration or login as `Authorization: Bearer <token>`.

| Method | Route | Access and purpose |
| --- | --- | --- |
| GET | `/` | Public health check |
| POST | `/api/auth/register` | Public. Send `name`, `email`, and `password` |
| POST | `/api/auth/login` | Public and rate-limited. Send `email` and `password` |
| POST | `/api/auth/logout` | Send the current JWT to revoke it |
| GET | `/api/accounts` | List the signed-in user's accounts |
| POST | `/api/accounts` | Create an account for the signed-in user. No request body needed |
| GET | `/api/accounts/balance/:accountId` | Read the balance of an account owned by the signed-in user |
| POST | `/api/transactions` | Transfer funds. Send `fromAccount`, `toAccount`, `amount`, and `idempotencyKey` |
| POST | `/api/transactions/system/initial-funds` | System users only. Send `toAccount`, `amount`, and `idempotencyKey` |

Amounts are positive rupee values with up to two decimal places. A new transfer returns `201 Created`. A successful replay returns `200 OK`, and reusing a key with different transfer details returns `409 Conflict`. If a request times out or the API cannot confirm the result, retry the same payload and key.

## Deployment

| Service | Setup |
| --- | --- |
| Render web service | Deploy from the repo root. Use `npm ci` to install dependencies and `npm start` to launch the API. Set `MONGO_URI` to a MongoDB deployment that supports transactions, `JWT_SECRET` to a deployment secret, and `REDIS_URL` to the Render Key Value internal URL. The web service and Key Value instance must share a workspace and region to use that URL. |
| Vercel frontend | Use `frontend` as the root directory and the Vite framework preset. [frontend/vercel.json](frontend/vercel.json) forwards `/api/*` to Render and serves the React app on direct visits to routes such as `/register` and `/accounts`. Update the API rewrite if you deploy to a different backend URL. |

To enable Gmail delivery, set `EMAIL_USER`, `CLIENT_ID`, `CLIENT_SECRET`, and `REFRESH_TOKEN` on the backend. Email credentials are optional for trying the local account and transfer flows.

## Project layout

```text
LedgerLock/
├── src/
│   ├── config/         # MongoDB and Redis connections
│   ├── controller/     # Auth, account, and transfer request handlers
│   ├── middleware/     # JWT authentication and login rate limiting
│   ├── models/         # User, account, transaction, ledger, and revoked-token schemas
│   ├── routes/         # Express API routes
│   └── services/       # Email delivery
├── frontend/src/
│   ├── App.jsx         # Routes and session state
│   ├── auth/           # Login and registration form
│   └── accounts/       # Account list, balances, and transfer form
├── docker/             # MongoDB replica-set initialization
├── compose.yaml        # Local API, MongoDB, and Redis
└── server.js           # Backend entry point
```

## Verify changes

With Docker running, use `npm test` from the repo root. The integration suite
starts a separate Compose project with MongoDB and Redis, exercises the HTTP
API, and removes the temporary containers and database volume afterward.
The suite checks concurrent transfers, idempotent retries, insufficient funds,
JWT revocation, and the login rate limit. Gmail delivery is stubbed for the test run.

**Verified locally with Docker:** 5 passed, 0 failed.

To verify the frontend:

```sh
cd frontend
npm run lint
npm run build
```
