const userModel = require('../models/user.model')
const jwt = require('jsonwebtoken')
const emailService = require('../services/email.service')
const tokenBlacklistModel = require('../models/blacklist.model')
const { randomUUID } = require('node:crypto')

function signSessionToken(userId) {
    return jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: '3d', jwtid: randomUUID() })
}

/**
 * - user register controller 
 * - POST /api/auth/register
 */
async function userRegisterController(req, res) {
    const { email, password, name } = req.body || {}

    if (typeof email !== 'string' || typeof name !== 'string' || !name.trim() ||
        typeof password !== 'string' || password.length < 6 || Buffer.byteLength(password) > 72) {
        return res.status(400).json({ message: 'Enter your name, a valid email, and a password of at least six characters and at most 72 bytes.' })
    }

    const normalizedEmail = email.trim().toLowerCase()

    const isExists = await userModel.findOne({
        email: normalizedEmail
    })

    if(isExists) {
        return res.status(422).json({
            message: 'User already exists with this email',
            status: 'failed'
        })
    }

    let user
    try {
        user = await userModel.create({ email: normalizedEmail, password, name: name.trim() })
    } catch (error) {
        if (error.code === 11000 && error.keyPattern?.email) {
            return res.status(422).json({ message: 'User already exists with this email', status: 'failed' })
        }

        if (error.name === 'ValidationError') {
            return res.status(400).json({ message: 'Enter a valid email and password.' })
        }

        throw error
    }

    const token = signSessionToken(user._id)

    res.cookie('token', token)

    res.status(201).json({
        user: {
            _id: user._id,
            email: user.email,
            name: user.name,
        },
        token
    })

    await emailService.sendRegistrationEmail(user.email, user.name)

}

/**
 * - user login controller 
 * - POST /api/auth/login
 */
async function userLoginController(req, res) {
    const { email, password } = req.body

    const user = await userModel.findOne({ email }).select('+password')

    if(!user) {
        return res.status(401).json({
            message: 'Email or password is invalid'
        })
    }

    const isValidPassword = await user.comparePassword(password)

    if(!isValidPassword) {
        return res.status(401).json({
            message: 'Email or password is invalid'
        })
    }

    const token = signSessionToken(user._id)

    res.cookie('token', token)

    res.status(200).json({
        user: {
            message: 'User logged in successfully',
            _id: user._id,
            email: user.email,
            name: user.name,
        },
        token
    })
}

/**
 * - user logout controller
 * - POST /api/auth/logout
 */
async function userLogoutController(req, res) {
    const token = req.cookies.token || req.headers.authorization?.split(" ")[ 1 ]

    if (!token) {
        return res.status(200).json({
            message: 'User logged out successfully'
        })
    }

    try {
        jwt.verify(token, process.env.JWT_SECRET)
    } catch (error) {
        if (!(error instanceof jwt.JsonWebTokenError)) {
            throw error
        }

        res.clearCookie('token')
        return res.status(200).json({ message: 'User logged out successfully' })
    }

    await tokenBlacklistModel.updateOne({ token }, { $setOnInsert: { token } }, { upsert: true })

    res.clearCookie('token')

    res.status(200).json({
        message: 'User logged out successfully'
    })
}

module.exports = { userRegisterController, userLoginController, userLogoutController }
