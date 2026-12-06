import { execFileSync } from 'node:child_process'
import { sep } from 'node:path'

export interface RunningProcess {
  pid: number
  command: string | null
}

export function leftoversOf(processes: readonly RunningProcess[], root: string): number[] {
  const inside = `${root}${sep}`.toLowerCase()
  return processes
    .filter((entry) => entry.command?.toLowerCase().includes(inside))
    .map((entry) => entry.pid)
}

function runningProcesses(name: string): RunningProcess[] {
  if (process.platform !== 'win32') return []
  const query = [
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8;',
    `$found = @(Get-CimInstance Win32_Process -Filter "Name='${name}'" |`,
    "Select-Object @{n='pid';e={$_.ProcessId}}, @{n='command';e={$_.CommandLine}});",
    'ConvertTo-Json -InputObject $found -Compress'
  ].join(' ')
  const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', query], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024
  })
  return JSON.parse(output.trim() || '[]') as RunningProcess[]
}

export function stopLeftovers(root: string, name = 'electron.exe'): number[] {
  return leftoversOf(runningProcesses(name), root).filter((pid) => {
    try {
      process.kill(pid)
      return true
    } catch {
      return false
    }
  })
}
