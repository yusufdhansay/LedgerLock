const { execFileSync } = require('node:child_process')
const { randomUUID, randomBytes } = require('node:crypto')
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')

const root = resolve(__dirname, '..')
const project = 'ledgerlock-test-' + randomUUID()
const jwtSecret = randomBytes(32).toString('hex')
const temporaryDirectory = mkdtempSync(join(tmpdir(), 'ledgerlock-test-'))
const envFile = join(temporaryDirectory, '.env')
writeFileSync(envFile, '')

function compose(args) {
    execFileSync('docker', [
        'compose', '-f', 'compose.yaml', '--env-file', envFile, '-p', project, ...args,
    ], {
        cwd: root,
        env: { ...process.env, JWT_SECRET: jwtSecret },
        stdio: 'inherit',
    })
}

try {
    compose([
        'run', '--rm', '--build', '-T', '-e', 'LEDGERLOCK_INTEGRATION_TEST=1',
        '-v', join(root, 'test') + ':/app/test:ro',
        'api', 'node', '--test', 'test/integration.test.js',
    ])
} catch (error) {
    console.error('LedgerLock integration tests failed:', error.message)
    process.exitCode = 1
} finally {
    try {
        compose(['down', '--volumes', '--rmi', 'local'])
    } catch (error) {
        console.error('Could not clean up the temporary test stack:', error.message)
        process.exitCode = 1
    } finally {
        rmSync(temporaryDirectory, { recursive: true, force: true })
    }
}
