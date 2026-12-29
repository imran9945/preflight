import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { open } from "../core/file.ts";

let server: Server;
let base: string;
const requested: string[] = [];

beforeAll(() => {
  server = createServer((req, res) => {
    requested.push(`${req.method} ${req.url}`);
    if (req.url === "/start") return void res.writeHead(302, { location: "/" }).end();
    if (req.url === "/.well-known/security.txt")
      return void res.end("Contact: x\nExpires: 2099-01-01T00:00:00Z");
    res.setHeader("set-cookie", ["sid=1", "theme=dark; Secure; SameSite=Lax"]);
    if (req.url !== "/") return void res.writeHead(404).end("nope");
    res.end('<a href="/privacy">Privacy</a>');
  }).listen(0);
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());

const cli = (...args: string[]) =>
  new Promise<{ code: number; out: string; err: string }>((resolve) =>
    execFile("node_modules/.bin/tsx", ["scan/cli.ts", ...args], (error, out, err) =>
      resolve({ code: error ? Number(error.code) : 0, out, err }),
    ),
  );

it("scans a real server, saves a file the checklist can open, and only reads", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "preflight-")), "scan.json");
  const { code, out } = await cli(`${base}/start`, "-o", file);
  expect(code).toBe(1);
  expect(out).toMatch(/sid lacks Secure, HttpOnly, SameSite/);
  expect(out).toMatch(/does not mean that the app is secure/);
  const opened = open(readFileSync(file, "utf8"));
  expect(opened.kind === "scan" && opened.scan.target).toBe(`${base}/`);
  expect(requested.sort()).toEqual([
    "GET /",
    "GET /.well-known/security.txt",
    "GET /preflight-check-this-page-should-not-exist",
    "GET /start",
  ]);
}, 20_000);

it("explains an address that can't be used", async () => {
  expect(await cli("http://localhost:1")).toMatchObject({
    code: 2,
    err: expect.stringMatching(/Could not reach/),
  });
  expect(await cli("https://")).toMatchObject({ code: 2, err: expect.stringMatching(/not a web address/) });
  expect((await cli("--help")).code).toBe(0);
}, 20_000);
