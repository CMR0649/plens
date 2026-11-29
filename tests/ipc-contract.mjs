#!/usr/bin/env node
/** 核对 Tauri 注册命令、前端 invokeCommand 与 ARCHITECTURE.md 表格。 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const backend = readFileSync(join(root, "src-tauri/src/lib.rs"), "utf8");
const architecture = readFileSync(join(root, "ARCHITECTURE.md"), "utf8");
const rustSources = [];
const walkRust = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walkRust(path);
    else if (name.endsWith(".rs")) rustSources.push(readFileSync(path, "utf8"));
  }
};
walkRust(join(root, "src-tauri/src"));
const rustText = rustSources.join("\n");

const commands = [...backend.matchAll(/commands::(?:\w+::)?(\w+)/g)].map((m) => m[1]);
const uniqueCommands = [...new Set(commands)].sort();

const frontendFiles = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(ts|tsx)$/.test(name)) frontendFiles.push(path);
  }
};
walk(join(root, "src"));
const invoked = new Set();
for (const file of frontendFiles) {
  const text = readFileSync(file, "utf8");
  for (const match of text.matchAll(/invokeCommand<[^>]*>\(\s*"([^"]+)"/g)) {
    invoked.add(match[1]);
  }
}

const eventNames = [...new Set([...rustText.matchAll(/"((?:audio|spectrum):\/\/[^"]+)"/g)].map((m) => m[1]))].sort();
const missingInFrontend = uniqueCommands.filter((name) => name !== "app_info" && !invoked.has(name));
const missingInArchitecture = uniqueCommands.filter((name) => !architecture.includes(`\`${name}\``));
const missingEvents = eventNames.filter((name) => !architecture.includes(`\`${name}\``));
const extraInvokes = [...invoked].filter((name) => !uniqueCommands.includes(name)).sort();

const rows = [
  ["后端命令", uniqueCommands.join(", ")],
  ["前端未封装", missingInFrontend.length ? missingInFrontend.join(", ") : "无"],
  ["ARCHITECTURE 缺命令", missingInArchitecture.length ? missingInArchitecture.join(", ") : "无"],
  ["ARCHITECTURE 缺事件", missingEvents.length ? missingEvents.join(", ") : "无"],
  ["前端多余 invoke", extraInvokes.length ? extraInvokes.join(", ") : "无"],
  ["事件", eventNames.join(", ")],
];
for (const [name, value] of rows) console.log(`${name}: ${value}`);
const ok = !missingInFrontend.length && !missingInArchitecture.length && !missingEvents.length && !extraInvokes.length;
if (!ok) process.exitCode = 1;
