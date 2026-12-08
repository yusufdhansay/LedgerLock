const redisClient = require('../config/redis')

const MAX_ATTEMPTS = 5
const WINDOW_SECONDS = 60

const incrementLoginAttempts = `
    local attempts = redis.call('INCR', KEYS[1])
    if attempts == 1 then
        redis.call('EXPIRE', KEYS[1], ARGV[1])
    end
    return {attempts, redis.call('TTL', KEYS[1])}
`

async function loginRateLimit(req, res, next) {
    const key = `rate-limit:login:${req.ip}`

    try {
        const [attempts, secondsRemaining] = await redisClient.eval(
            incrementLoginAttempts,
            {
                keys: [key],
                arguments: [String(WINDOW_SECONDS)],
            }
        )

        if(attempts > MAX_ATTEMPTS) {
            res.set('Retry-After', String(Math.max(1, secondsRemaining)))

            return res.status(429).json({
                message: 'Too many login attempts. Try again later'
            })
        }
    } catch (error) {
        console.error('Login rate limiter error:', error.message)

        return res.status(503).json({
            message: 'Login is temporarily unavailable. Try again later'
        })
    }

    return next()
}

module.exports = loginRateLimit