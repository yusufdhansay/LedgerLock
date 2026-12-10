const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { once } = require('node:events')
const { after, before, mock, test } = require('node:test')
const mongoose = require('mongoose')
const jwt = require('jsonwebtoken')
const nodemailer = require('nodemailer')
const userModel = require('../src/models/user.model')
const ledgerModel = require('../src/models/ledger.model')
const transactionModel = require('../src/models/transaction.model')

const password = 'ledgerlock-test-password'
let redisClient
let server
let baseUrl
let systemToken

before(async () => {
    assert.equal(process.env.LEDGERLOCK_INTEGRATION_TEST, '1', 'Run integration tests with npm test.')
    assert.equal(process.env.MONGO_URI, 'mongodb://mongo:27017/ledgerlock?replicaSet=rs0')
    assert.equal(process.env.REDIS_URL, 'redis://redis:6379')

    // Let the API run its real logic without contacting Gmail.
    mock.method(nodemailer, 'createTransport', () => ({
        verify() {},
        async sendMail() {
            return { messageId: 'local-test-email' }
        },
    }))
    const app = require('../src/app')
    redisClient = require('../src/config/redis')

    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10_000 })
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()))
    await redisClient.connect()
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    baseUrl = 'http://127.0.0.1:' + server.address().port

    const systemUser = await userModel.create({
        name: 'Test treasury', email: 'treasury@example.test', password, systemUser: true,
    })
    systemToken = jwt.sign({ userId: systemUser.id }, process.env.JWT_SECRET, { expiresIn: '10m' })
    await createAccount(systemToken)
})

after(async () => {
    try {
        if (server) await new Promise((resolve) => server.close(resolve))
        if (redisClient?.isOpen) await redisClient.close()
    } finally {
        await mongoose.disconnect()
        mock.restoreAll()
    }
})

async function request(path, { method = 'GET', token, body } = {}) {
    const headers = {}
    if (token) headers.Authorization = 'Bearer ' + token
    if (body) headers['Content-Type'] = 'application/json'

    const response = await fetch(baseUrl + '/api' + path, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(10_000),
    })

    return { status: response.status, data: await response.json(), headers: response.headers }
}

function post(path, body, token) {
    return request(path, { method: 'POST', body, token })
}

async function registerUser() {
    const email = randomUUID() + '@example.test'
    const result = await post('/auth/register', { name: 'Test user', email, password })
    assert.equal(result.status, 201, JSON.stringify(result.data))
    return { email, token: result.data.token }
}

async function createAccount(token) {
    const result = await post('/accounts', undefined, token)
    assert.equal(result.status, 201, JSON.stringify(result.data))
    return result.data.account._id
}

async function balance(accountId, token) {
    const result = await request('/accounts/balance/' + accountId, { token })
    assert.equal(result.status, 200, JSON.stringify(result.data))
    return result.data.balance
}

async function fundedAccounts(recipientCount = 1) {
    const { token } = await registerUser()
    const fromAccount = await createAccount(token)
    const recipients = await Promise.all(Array.from({ length: recipientCount }, () => createAccount(token)))
    const funding = await post('/transactions/system/initial-funds', {
        toAccount: fromAccount, amount: 100, idempotencyKey: randomUUID(),
    }, systemToken)
    assert.equal(funding.status, 201, JSON.stringify(funding.data))

    return { token, fromAccount, recipients }
}

test('concurrent transfers cannot overdraw a shared sender', async () => {
    const { token, fromAccount, recipients } = await fundedAccounts(2)
    const responses = await Promise.all(recipients.map((toAccount) =>
        post('/transactions', { fromAccount, toAccount, amount: 80, idempotencyKey: randomUUID() }, token)
    ))

    assert.deepEqual(responses.map(({ status }) => status).sort(), [201, 400])
    const rejected = responses.find(({ status }) => status === 400)
    assert.equal(rejected.data.message, 'Insufficient balance.')
    assert.equal(await balance(fromAccount, token), 20)
    const recipientBalances = await Promise.all(recipients.map((accountId) => balance(accountId, token)))
    assert.deepEqual(recipientBalances.sort((first, second) => first - second), [0, 80])
    assert.equal(await transactionModel.countDocuments({ fromAccount }), 1)
})

test('retrying a completed transfer returns the original transfer and ledger pair', async () => {
    const { token, fromAccount, recipients: [toAccount] } = await fundedAccounts()
    const payload = { fromAccount, toAccount, amount: 40, idempotencyKey: randomUUID() }

    const first = await post('/transactions', payload, token)
    assert.equal(first.status, 201)
    const replay = await post('/transactions', payload, token)
    assert.equal(replay.status, 200)
    assert.equal(replay.data.transaction._id, first.data.transaction._id)
    assert.equal(await transactionModel.countDocuments({ fromAccount }), 1)
    const entries = await ledgerModel.find({ transaction: first.data.transaction._id })
        .sort({ type: 1 }).lean()
    assert.deepEqual(entries.map(({ type, account, amount }) => [type, String(account), amount]), [
        ['CREDIT', toAccount, 40],
        ['DEBIT', fromAccount, 40],
    ])
    assert.equal(await balance(fromAccount, token), 60)
    assert.equal(await balance(toAccount, token), 40)
})

test('an insufficient-funds transfer leaves both balances and the ledger unchanged', async () => {
    const { token, fromAccount, recipients: [toAccount] } = await fundedAccounts()
    const ledgerFilter = { account: { $in: [fromAccount, toAccount] } }
    const beforeEntries = await ledgerModel.countDocuments(ledgerFilter)

    const result = await post('/transactions', { fromAccount, toAccount, amount: 101, idempotencyKey: randomUUID() }, token)

    assert.equal(result.status, 400)
    assert.equal(result.data.message, 'Insufficient balance.')
    assert.equal(await balance(fromAccount, token), 100)
    assert.equal(await balance(toAccount, token), 0)
    assert.equal(await ledgerModel.countDocuments(ledgerFilter), beforeEntries)
    assert.equal(await transactionModel.countDocuments({ fromAccount }), 0)
})

test('signing out revokes a login token', async () => {
    const { email } = await registerUser()
    const login = await post('/auth/login', { email, password })
    assert.equal(login.status, 200)
    const { token } = login.data

    assert.equal((await request('/accounts', { token })).status, 200)
    assert.equal((await post('/auth/logout', undefined, token)).status, 200)
    assert.equal((await request('/accounts', { token })).status, 401)
    assert.equal((await post('/auth/logout', undefined, token)).status, 200)
})

test('the sixth login request is rate limited with a Retry-After header', async () => {
    // Each test request originates from the same loopback IP.
    await redisClient.del('rate-limit:login:127.0.0.1')
    const { email } = await registerUser()

    for (let attempt = 0; attempt < 5; attempt++) {
        assert.equal((await post('/auth/login', { email, password: 'wrong-password' })).status, 401)
    }

    const blocked = await post('/auth/login', { email, password })
    assert.equal(blocked.status, 429)
    assert.match(blocked.headers.get('retry-after'), /^[1-9]\d*$/)
    assert.ok(Number(blocked.headers.get('retry-after')) <= 60)
})
