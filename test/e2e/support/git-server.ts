import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { GIT_PORT } from './environment.ts'

export const REPOSITORY_URL = `http://host.docker.internal:${GIT_PORT}/repo.git`

/** Dépôt temporaire servi en HTTP, comme le ferait une forge. */
export class GitServer {
  private readonly directory = mkdtempSync(join(tmpdir(), 'nkserv-git-'))
  private readonly server = http.createServer((request, response) => {
    const protocol = request.headers['git-protocol']
    const advertise = request.url!.includes('/info/refs')
    response.setHeader('content-type', `application/x-git-upload-pack-${advertise ? 'advertisement' : 'result'}`)
    if (advertise) response.write('001e# service=git-upload-pack\n0000')
    const args = ['upload-pack', '--stateless-rpc', ...(advertise ? ['--advertise-refs'] : []), this.directory]
    const git = spawn('git', args, { env: { ...process.env, ...(protocol ? { GIT_PROTOCOL: String(protocol) } : {}) } })
    if (!advertise) request.pipe(git.stdin)
    git.stdout.pipe(response)
  })

  start() {
    this.git('init', '-q', '-b', 'main')
    // Sous Linux, les conteneurs passent par l'interface docker0 : NKSERV_HOST=0.0.0.0 les laisse entrer.
    this.server.listen(GIT_PORT, process.env.NKSERV_HOST ?? '127.0.0.1')
  }

  stop() {
    this.server.close()
    this.server.closeAllConnections()
    rmSync(this.directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }

  commit(files: Record<string, string>): string {
    for (const [name, content] of Object.entries(files)) {
      mkdirSync(dirname(join(this.directory, name)), { recursive: true })
      writeFileSync(join(this.directory, name), content)
    }
    this.git('add', '-A')
    this.git('commit', '-qm', 'test', '--allow-empty')
    return this.git('rev-parse', 'HEAD')
  }

  /** Étiquette de version, comme une publication. */
  tag(name: string) {
    this.git('tag', '-f', name)
  }

  /** Branche sans rapport avec la principale, ne contenant que ces fichiers. */
  branch(name: string, files: Record<string, string>): string {
    this.git('checkout', '-q', '--orphan', name)
    this.git('rm', '-rqf', '--ignore-unmatch', '.')
    const commit = this.commit(files)
    this.git('checkout', '-q', 'main')
    return commit
  }

  /** Nouveau commit sur une branche existante. */
  update(name: string, files: Record<string, string>): string {
    this.git('checkout', '-q', name)
    const commit = this.commit(files)
    this.git('checkout', '-q', 'main')
    return commit
  }

  private git(...args: string[]) {
    const identity = ['-c', 'user.name=test', '-c', 'user.email=test@nkserv.test']
    return execFileSync('git', ['-C', this.directory, ...identity, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  }
}
