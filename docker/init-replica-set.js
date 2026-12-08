try {
    rs.status()
} catch (error) {
    if (error.codeName !== 'NotYetInitialized') {
        throw error
    }

    rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: 'mongo:27017' }] })
}

const deadline = Date.now() + 60_000
while (!db.hello().isWritablePrimary) {
    if (Date.now() >= deadline) {
        throw new Error('MongoDB did not elect a writable primary within 60 seconds')
    }

    sleep(1000)
}

print('MongoDB replica set is ready')
