#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cancel, isCancel, select, text } from "@clack/prompts";
import { execa } from "execa";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packagesDir = path.join(repoRoot, "packages");

/** Build and publish order: the frameworks' packages depend on the client. Folders not listed go last. */
const ORDER = ["client", "react", "vue"];

function ensureNotCanceled(value) {
  if (isCancel(value)) {
    cancel("Operation cancelled.");
    process.exit(0);
  }
  return value;
}

/** Logs in with pnpm, which keeps its own token apart from npm's `~/.npmrc` and publishes with that one. */
async function ensurePnpmAuth() {
  const { exitCode } = await execa("pnpm", ["whoami"], { cwd: repoRoot, reject: false });
  if (exitCode === 0) {
    return;
  }

  // Interactive login (OTP/Enter) must be supported.
  await execa("pnpm", ["login"], { cwd: repoRoot, stdio: "inherit" });
}

/** The publishable packages under packages/: named, not private, with a build script. */
async function getPackages() {
  const entries = await fs.readdir(packagesDir, { withFileTypes: true });

  const items = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) {
      continue;
    }
    const manifestPath = path.join(packagesDir, entry.name, "package.json");
    let manifest;
    try {
      manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
    } catch {
      continue;
    }
    if (typeof manifest.name !== "string" || manifest.private || typeof manifest.scripts?.build !== "string") {
      continue;
    }
    items.push({ pkg: entry.name, packageName: manifest.name, manifestPath });
  }

  return items.sort((a, b) => a.packageName.localeCompare(b.packageName, "en"));
}

function bumpSemver(version, versionType) {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!m) {
    throw new Error(`Unsupported version format: ${version}`);
  }

  const [major, minor, patch] = m.slice(1).map(Number);
  switch (versionType) {
    case "patch":
      return `${major}.${minor}.${patch + 1}`;
    case "minor":
      return `${major}.${minor + 1}.0`;
    case "major":
      return `${major + 1}.0.0`;
    default:
      throw new Error(`Unsupported versionType: ${versionType}`);
  }
}

async function bumpPackageVersion(manifestPath, versionType) {
  const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
  if (typeof manifest.version !== "string") {
    throw new Error(`Missing or invalid "version" in ${manifestPath}`);
  }

  manifest.version = bumpSemver(manifest.version, versionType);
  await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  return manifest.version;
}

async function getCurrentGitBranch() {
  const { stdout } = await execa("git", ["branch", "--show-current"], { cwd: repoRoot });
  const branch = stdout.trim();
  if (!branch) {
    throw new Error("Unable to determine current git branch (detached HEAD?)");
  }
  return branch;
}

function orderIndex(pkg) {
  const i = ORDER.indexOf(pkg);
  return i === -1 ? ORDER.length : i;
}

/** Whether the version in the package's manifest is already on the registry. */
async function isPublished(target) {
  const { version } = JSON.parse(await fs.readFile(target.manifestPath, "utf8"));
  const { stdout } = await execa("npm", ["view", `${target.packageName}@${version}`, "version"], { cwd: repoRoot, reject: false });
  return stdout.trim() === version;
}

async function bumpAndPush(targets) {
  const versionType = ensureNotCanceled(
    await select({
      message: "Choose a version type",
      options: [
        { value: "major", label: "Major" },
        { value: "minor", label: "Minor" },
        { value: "patch", label: "Patch" },
      ],
    }),
  );

  const commitMessage = ensureNotCanceled(
    await text({
      message: "Commit message",
      placeholder: targets.length > 1 ? "chore: publish all packages" : `chore: publish ${targets[0].pkg}`,
      validate: (v) => (v.trim().length === 0 ? "Required" : undefined),
    }),
  );

  for (const t of targets) {
    const version = await bumpPackageVersion(t.manifestPath, versionType);
    console.log(`${t.packageName} -> ${version}`);
  }

  // Stage only the manifests just rewritten, so nothing else in the tree (a local .npmrc holding a token) is swept in.
  await execa("git", ["add", "--", ...targets.map((t) => t.manifestPath)], { cwd: repoRoot, stdio: "inherit" });
  const { exitCode } = await execa("git", ["diff", "--cached", "--quiet"], { cwd: repoRoot, reject: false });
  if (exitCode !== 0) {
    await execa("git", ["commit", "-m", commitMessage], { cwd: repoRoot, stdio: "inherit" });
  } else {
    console.log("No staged changes — skipping commit.");
  }

  const branch = process.env.PUBLISH_BRANCH?.trim() || (await getCurrentGitBranch());
  if (!/^[A-Za-z0-9/_.-]+$/.test(branch)) {
    throw new Error(`Invalid branch name "${branch}". Allowed characters: letters, digits, "/", "_", ".", "-".`);
  }
  await execa("git", ["push", "-u", "origin", branch], { cwd: repoRoot, stdio: "inherit" });
}

/** Publishes the chosen packages, bumping their versions first or, without `bump`, retrying the versions already committed. */
async function publish(publishAll, bump) {
  const allPackages = await getPackages();
  if (allPackages.length === 0) {
    throw new Error("No packages found under packages/");
  }

  let targets = allPackages;
  if (!publishAll) {
    const pkg = ensureNotCanceled(
      await select({
        message: "Choose a package",
        options: [{ value: "__all__", label: "All packages" }, ...allPackages.map((p) => ({ value: p.pkg, label: p.packageName }))],
      }),
    );
    if (pkg !== "__all__") {
      targets = allPackages.filter((p) => p.pkg === pkg);
    }
  }

  if (bump) {
    await bumpAndPush(targets);
  } else {
    // A retry after a run that failed partway skips what that run already published.
    const unpublished = [];
    for (const t of targets) {
      if (await isPublished(t)) {
        console.log(`${t.packageName} is already published at this version — skipping.`);
      } else {
        unpublished.push(t);
      }
    }
    targets = unpublished;
    if (targets.length === 0) {
      console.log("Nothing to publish.");
      return;
    }
  }

  const sortedTargets = [...targets].sort((a, b) => orderIndex(a.pkg) - orderIndex(b.pkg));

  // Build everything first, so a failed build publishes nothing.
  for (const t of sortedTargets) {
    await execa("pnpm", ["-F", t.packageName, "build"], { cwd: repoRoot, stdio: "inherit" });
  }

  // pnpm's git checks require a clean tree on main; bypassing them is a deliberate opt-in.
  const skipGitChecks = process.env.PUBLISH_SKIP_GIT_CHECKS === "1";
  if (skipGitChecks) {
    console.warn("PUBLISH_SKIP_GIT_CHECKS=1 — publishing without pnpm branch/clean-tree checks.");
  }
  const publishArgs = ["publish", "--tag", "latest", ...(skipGitChecks ? ["--no-git-checks"] : [])];

  // Publish may prompt (OTP / confirmation), so stdio stays inherited.
  for (let i = 0; i < sortedTargets.length; i++) {
    if (i > 0) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    await execa("pnpm", ["-F", sortedTargets[i].packageName, ...publishArgs], { cwd: repoRoot, stdio: "inherit" });
  }
}

/** Deletes every node_modules folder in the repo. */
async function removeNodeModules(dir = repoRoot) {
  let removed = 0;
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === ".git") {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.name === "node_modules") {
      await fs.rm(fullPath, { recursive: true, force: true });
      console.log(`Removed: ${fullPath}`);
      removed++;
    } else {
      removed += await removeNodeModules(fullPath);
    }
  }
  return removed;
}

console.clear();
const intent = ensureNotCanceled(
  await select({
    message: "What do you intend to do?",
    options: [
      { value: "publish", label: "Publish a package" },
      { value: "publish-all", label: "Publish all packages" },
      { value: "publish-current", label: "Publish without bumping (retry a failed publish)" },
      { value: "housekeeping", label: "Housekeeping" },
    ],
  }),
);

switch (intent) {
  case "publish":
  case "publish-all":
    await ensurePnpmAuth();
    await publish(intent === "publish-all", true);
    break;
  case "publish-current":
    await ensurePnpmAuth();
    await publish(false, false);
    break;
  case "housekeeping": {
    const removed = await removeNodeModules();
    console.log(`Removed ${removed} node_modules folder${removed === 1 ? "" : "s"}.`);
    break;
  }
  default:
    throw new Error(`Unsupported intent: ${intent}`);
}
