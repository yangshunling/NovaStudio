import assert from "node:assert/strict";
import { test } from "node:test";
import { languageForFile } from "../src/shared/code-language.ts";

test("按扩展名识别代码语言", () => {
  assert.equal(languageForFile("src/app.ts"), "typescript");
  assert.equal(languageForFile("src/App.tsx"), "tsx");
  assert.equal(languageForFile("index.HTML"), "html");
  assert.equal(languageForFile("README.md"), "markdown");
  assert.equal(languageForFile("styles/main.scss"), "scss");
  assert.equal(languageForFile("Cargo.toml"), "toml");
  assert.equal(languageForFile("Program.cs"), "csharp");
  assert.equal(languageForFile("Main.kt"), "kotlin");
  assert.equal(languageForFile("config.yaml"), "yaml");
  assert.equal(languageForFile("package-lock.json"), "json");
});

test("按完整文件名识别无固定扩展名的配置文件", () => {
  assert.equal(languageForFile("Dockerfile"), "dockerfile");
  assert.equal(languageForFile("deploy/Makefile"), "makefile");
  assert.equal(languageForFile("nginx.conf"), "nginx");
  assert.equal(languageForFile("C:\\proj\\Dockerfile"), "dockerfile");
});

test("未知或纯文本文件回退为 text", () => {
  assert.equal(languageForFile("notes.txt"), "text");
  assert.equal(languageForFile("archive.bin"), "text");
  assert.equal(languageForFile("LICENSE"), "text");
  assert.equal(languageForFile(""), "text");
});
