#!/usr/bin/env node
/**
 * 跨平台桌面构建脚本。
 * 用法：pnpm build:desktop [-- --bundles deb,appimage]
 *
 * 如果 cargo 不在 PATH（例如只用 rustup toolchain 目录安装），
 * 自动从 ~/.cargo/bin 或 ~/.rustup/toolchains/<version>/bin 中查找并注入 PATH。
 */
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { spawnSync } from "node:child_process";

const isWindows = process.platform === "win32";
const pnpm = isWindows ? "pnpm.cmd" : "pnpm";
const cargoName = isWindows ? "cargo.exe" : "cargo";
const pathKey = Object.keys(process.env).find((key) => key.toLowerCase() === "path") ?? "PATH";

function cargoOnPath() {
  for (const dir of (process.env[pathKey] ?? "").split(delimiter)) {
    if (dir && existsSync(join(dir, cargoName))) return dir;
  }
  return null;
}

function cargoCandidates() {
  const candidates = [];
  const cargoHome = process.env.CARGO_HOME;
  const rustupHome = process.env.RUSTUP_HOME ?? join(homedir(), ".rustup");

  if (cargoHome) candidates.push(join(cargoHome, "bin"));
  candidates.push(join(homedir(), ".cargo", "bin"));

  const toolchainsDir = join(rustupHome, "toolchains");
  if (existsSync(toolchainsDir)) {
    const toolchains = readdirSync(toolchainsDir)
      .filter((name) => existsSync(join(toolchainsDir, name, "bin", cargoName)))
      .sort()
      .reverse();
    for (const name of toolchains) {
      candidates.push(join(toolchainsDir, name, "bin"));
    }
  }
  return candidates;
}

function ensureRustToolchain() {
  const existing = cargoOnPath();
  if (existing) {
    return;
  }

  const found = cargoCandidates().find((dir) => existsSync(join(dir, cargoName)));
  if (!found) {
    console.error(
      [
        "",
        "未找到 cargo。PitchLens 需要 Rust 1.95.0 或更新的稳定版。",
        "安装：https://rustup.rs/",
        "安装后请将 $HOME/.cargo/bin 加入 PATH，或重新运行本脚本（会自动查找 rustup toolchain）。",
        "",
      ].join("\n"),
    );
    process.exit(1);
  }

  process.env[pathKey] = `${found}${delimiter}${process.env[pathKey] ?? ""}`;
  console.log(`使用 Rust toolchain: ${found}`);
}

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

ensureRustToolchain();
const extra = process.argv.slice(2);
const defaultBundles = {
  linux: "deb",
  win32: "nsis",
  darwin: "dmg",
}[process.platform];
const bundleArgs =
  extra.length > 0 || !defaultBundles ? [] : ["--bundles", defaultBundles];

run(["typecheck"]);
run(["tauri", "build", ...bundleArgs, ...extra]);
console.log("\n构建完成。产物位于 src-tauri/target/release/bundle/。");
