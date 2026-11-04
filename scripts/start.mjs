import { spawn } from "node:child_process";

/** The site root the frontends render: the CMS's home page. */
const ROOT_KEY = "591beac8-97f7-4be4-893b-3e6615fce2e6";

const FRONTENDS = {
  astro: { example: "examples/astro", url: "https://localhost:5176" },
  next: { example: "examples/next", url: "https://localhost:5175", build: true },
  react: { example: "examples/vite-react", url: "https://localhost:5174" },
  vue: { example: "examples/vite-vue", url: "https://localhost:5177" },
};

const name = process.argv[2];
const frontend = FRONTENDS[name];
if (!frontend && name !== "razor") {
  console.error(`Usage: pnpm start:<${["razor", ...Object.keys(FRONTENDS)].join("|")}>`);
  process.exit(1);
}

const run = (command, env = {}) => spawn(command, { stdio: "inherit", shell: true, env: { ...process.env, ...env } });

const exited = (child) => new Promise((resolve) => child.on("exit", (code) => resolve(code ?? 1)));

// Next takes the packages' builds, as an installed package would.
if (frontend?.build) {
  const code = await exited(run("pnpm build"));
  if (code !== 0) {
    process.exit(code);
  }
}

// Without a frontend the CMS renders its own Razor views.
const children = [
  run("dotnet run --project CMS", frontend ? { Binbraco__Frontends__0__RootKey: ROOT_KEY, Binbraco__Frontends__0__Url: frontend.url } : {}),
];
if (frontend) {
  children.push(run(`pnpm --dir ${frontend.example} dev`));
}

// Ctrl+C reaches the children from the terminal; this waits for them rather than leaving them behind.
process.on("SIGINT", () => {});
process.on("SIGTERM", () => children.forEach((child) => child.kill("SIGTERM")));

const exits = children.map(exited);
const code = await Promise.race(exits);
children.forEach((child) => child.kill("SIGTERM"));
await Promise.all(exits);
process.exit(code);
