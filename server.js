require('dotenv').config()

const app = require('./src/app')
const connectDB = require('./src/config/db')
const redisClient = require('./src/config/redis')

async function start() {
    await redisClient.connect()
    connectDB()

    app.listen(3000, () => {
        console.log('Server running on port 3000')
    })
}

start().catch((error) => {
    console.error('Failed to start LedgerLock:', error.message)
    process.exit(1)
})