const transactionModel = require('../models/transaction.model')
const ledgerModel = require('../models/ledger.model')
const accountModel = require('../models/account.model')
const emailService = require('../services/email.service')
const mongoose = require('mongoose')

async function recordTransfer(req, res, initialFunds) {
    const { fromAccount, toAccount, amount: rawAmount, idempotencyKey } = req.body || {}
    const amountInput = ['number', 'string'].includes(typeof rawAmount) ? String(rawAmount) : ''
    const amount = Number(amountInput)
    const amountInPaise = Math.round(amount * 100)

    if (
        !mongoose.isObjectIdOrHexString(toAccount) ||
        (!initialFunds && !mongoose.isObjectIdOrHexString(fromAccount)) ||
        typeof idempotencyKey !== 'string' || !idempotencyKey.trim() || idempotencyKey.length > 128 ||
        !/^\d+(\.\d{1,2})?$/.test(amountInput) ||
        amountInPaise <= 0 || !Number.isSafeInteger(amountInPaise)
    ) {
        return res.status(400).json({ message: 'Provide valid account IDs, a positive amount with at most two decimal places, and an idempotency key.' })
    }

    const senderFilter = { user: req.user._id }
    if (!initialFunds) {
        senderFilter._id = fromAccount
    }

    try {
        const result = await mongoose.connection.transaction(async (session) => {
            const sender = await accountModel.findOne(senderFilter).session(session)
            if (!sender) {
                return { status: 404, message: 'Sender account not found.' }
            }

            if (sender._id.equals(toAccount)) {
                return { status: 400, message: 'Choose a different recipient account.' }
            }

            const previous = await transactionModel.findOne({ idempotencyKey }).session(session)
            if (previous) {
                if (!previous.fromAccount.equals(sender._id) || !previous.toAccount.equals(toAccount) || previous.amount !== amount) {
                    return { status: 409, message: 'This idempotency key is already in use for another transfer.' }
                }

                if (previous.status === 'COMPLETED') {
                    return { status: 200, message: 'Transaction already processed.', transaction: previous }
                }

                if (previous.status === 'PENDING') {
                    return { status: 503, message: 'Transaction is still processing. Retry the same submission.' }
                }

                return { status: 409, message: 'The previous transaction did not complete.' }
            }

            const recipient = await accountModel.findById(toAccount).session(session)
            if (!recipient || sender.status !== 'ACTIVE' || recipient.status !== 'ACTIVE') {
                return { status: 400, message: 'Both accounts must exist and be active.' }
            }

            if (sender.currency !== recipient.currency) {
                return { status: 400, message: 'Both accounts must use the same currency.' }
            }

            if (!initialFunds && Math.round((await sender.getBalance(session)) * 100) < amountInPaise) {
                return { status: 400, message: 'Insufficient balance.' }
            }

            // A write to each account makes concurrent ledger changes conflict.
            // MongoDB retries conflicting transactions with a fresh snapshot.
            await accountModel.updateMany(
                { _id: { $in: [sender._id, recipient._id] } },
                { $inc: { ledgerVersion: 1 } },
                { session, timestamps: false }
            )

            const [transaction] = await transactionModel.create([{
                fromAccount: sender._id,
                toAccount: recipient._id,
                amount,
                idempotencyKey,
                status: 'COMPLETED',
            }], { session })

            await ledgerModel.create([
                { account: sender._id, amount, transaction: transaction._id, type: 'DEBIT' },
                { account: recipient._id, amount, transaction: transaction._id, type: 'CREDIT' },
            ], { session, ordered: true })

            return {
                status: 201,
                message: initialFunds ? 'Initial funds transaction completed successfully.' : 'Transaction completed successfully.',
                transaction,
            }
        })

        const { status, ...body } = result
        res.status(status).json(body)

        if (status === 201 && !initialFunds) {
            emailService.sendTransactionEmail(req.user.email, req.user.name, amount, toAccount)
                .catch((error) => console.error('Transaction email failed:', error.message))
        }
    } catch (error) {
        if (error.code === 11000 && error.keyPattern?.idempotencyKey) {
            return res.status(409).json({ message: 'This idempotency key is already in use for another transfer.' })
        }

        console.error('Transfer failed:', error.message)
        return res.status(500).json({ message: 'Could not confirm the transaction. Retry the same submission.' })
    }
}

function createTransaction(req, res) {
    return recordTransfer(req, res, false)
}

function createInitialFundsTransaction(req, res) {
    return recordTransfer(req, res, true)
}

module.exports = { createTransaction, createInitialFundsTransaction }
