const { Router } = require('express')
const authMiddleware = require('../middleware/auth.middleware')
const transactionController = require('../controller/transaction.controller')

const transactionRouter = Router()

/**
 * - POST /api/transactions/
 * - Create a new transaction
 */
transactionRouter.post('/', authMiddleware.authMiddleware, transactionController.createTransaction )

/**
 * - POST /api/transactions/system/initial-funds
 * - Create initial funds transaction from system user
 */
transactionRouter.post('/system/initial-funds', authMiddleware.authSystemUserMiddleware, transactionController.createInitialFundsTransaction)

module.exports = transactionRouter