// ruleid: ts-no-shell
import { exec } from "node:child_process";
// ruleid: ts-no-shell
import { execSync, spawn } from "child_process";
import * as childProcess from "node:child_process";
// ok: ts-no-shell
import { execFile } from "node:child_process";

declare const input: string;

exec(`ls ${input}`);
execSync(`ls ${input}`);

// ruleid: ts-no-shell
spawn("ls", [input], { shell: true });

// ruleid: ts-no-shell
childProcess.execFileSync("ls", [input], { cwd: "/tmp", shell: "/bin/bash" });

// ok: ts-no-shell
spawn("ls", [input], { shell: false });

// ok: ts-no-shell
execFile("ls", ["-l", input]);

const pattern = /a+/;
// ok: ts-no-shell
pattern.exec(input);
