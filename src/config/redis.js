const { createClient } = require('redis')

const redisClient = createClient({
    url: process.env.REDIS_URL,
    disableOfflineQueue: true,
})

redisClient.on('error', (error) => {
    console.error('Redis error:', error.message)
})

module.exports = redisClient