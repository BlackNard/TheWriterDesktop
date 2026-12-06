import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { leftoversOf, removeRunFolder, stopLeftovers } from './leftovers'

const folders: string[] = []
const children: ChildProcess[] = []

afterEach(() => {
  for (const child of children.splice(0)) child.kill()
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

function runFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), 'thewriter-leftovers-'))
  folders.push(folder)
  return folder
}

function idle(argument: string): ChildProcess {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', '--', argument], {
    stdio: 'ignore'
  })
  children.push(child)
  return child
}

const exit = (child: ChildProcess) => new Promise((done) => child.once('exit', done))

describe('leftover processes of a test run', () => {
  it('names only the processes started inside this run folder', () => {
    const root = 'C:\\Temp\\thewriter-e2e-run-abc'
    const found = leftoversOf(
      [
        { pid: 1, command: `electron.exe . --log-net-log=${root}\\thewriter-e2e-x\\net-1.json` },
        { pid: 2, command: `electron.exe --user-data-dir="${root.toUpperCase()}\\x"` },
        { pid: 3, command: 'C:\\Programs\\TheWriter\\TheWriter.exe' },
        { pid: 4, command: `electron.exe --log-net-log=${root}def\\net-1.json` },
        { pid: 5, command: null }
      ],
      root
    )
    expect(found).toEqual([1, 2])
  })

  it('stops what this run left behind and nothing else', async () => {
    const root = runFolder()
    const left = idle(join(root, 'net.json'))
    const other = idle(join(runFolder(), 'net.json'))
    await Promise.all([left, other].map((child) => new Promise((done) => child.once('spawn', done))))
    const gone = exit(left)
    expect(stopLeftovers(root, process.platform === 'win32' ? 'node.exe' : 'node')).toEqual([
      left.pid
    ])
    await gone
    expect(other.exitCode).toBeNull()
  }, 30_000)
})

describe('removeRunFolder', () => {
  it('removes the folder and reports nothing', () => {
    const folder = runFolder()
    expect(removeRunFolder(folder)).toBeNull()
    expect(existsSync(folder)).toBe(false)
  })

  it('reports a folder that cannot be removed instead of throwing', () => {
    const refuse = () => {
      throw new Error('EPERM, Permission denied')
    }
    expect(removeRunFolder(runFolder(), refuse)).toBe('EPERM, Permission denied')
  })

  it('reports a failure that is not an error object', () => {
    const refuse = () => {
      throw 'busy'
    }
    expect(removeRunFolder(runFolder(), refuse)).toBe('busy')
  })
})
