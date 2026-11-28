#!/usr/bin/env node
/**
 * 跨平台桌面构建脚本。
 * 用法：pnpm build:desktop [-- --bundles deb,appimage]
 */
import { spawnSync } from "node:child_process";

const isWindows = process.platform === "win32";
const pnpm = isWindows ? "pnpm.cmd" : "pnpm";
const extra = process.argv.slice(2);
const defaultBundles = {
  linux: "deb",
  win32: "nsis",
  darwin: "dmg",
}[process.platform];
const bundleArgs =
  extra.length > 0 || !defaultBundles ? [] : ["--bundles", defaultBundles];

function run(args) {
  console.log(`\n$ ${pnpm} ${args.join(" ")}`);
  const result = spawnSync(pnpm, args, {
    stdio: "inherit",
    shell: isWindows,
    env: process.env,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run(["typecheck"]);
run(["tauri", "build", ...bundleArgs, ...extra]);
console.log("\n构建完成。产物位于 src-tauri/target/release/bundle/。");
