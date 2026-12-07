// Gate S10: Semgrep must reject a shell command built from input.
import { exec } from "node:child_process";

export function list(directory: string): void {
  exec(`ls ${directory}`);
}
