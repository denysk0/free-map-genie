import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
const version = pkg.version;
const prefix = `${pkg.name}-${version}`;
const releaseDir = path.resolve("release-assets");
const artifacts = {
  orion: {
    sourceDir: path.resolve(".output/firefox-mv3"),
    filename: `${prefix}-orion.xpi`,
  },
  firefox: {
    sourceDir: path.resolve(".output/firefox-mv3"),
    filename: `${prefix}-firefox.xpi`,
  },
  chrome: {
    sourceDir: path.resolve(".output/chrome-mv3"),
    filename: `${prefix}-chrome.zip`,
  },
};

const ensureReleaseDir = () => {
  fs.mkdirSync(releaseDir, { recursive: true });
};

const packageTarget = (target) => {
  const artifact = artifacts[target];
  if (!artifact) throw new Error(`Unknown target: ${target}`);
  if (!fs.existsSync(artifact.sourceDir)) {
    throw new Error(`Missing build output: ${artifact.sourceDir}`);
  }

  ensureReleaseDir();
  const destination = path.join(releaseDir, artifact.filename);
  fs.rmSync(destination, { force: true });
  execFileSync("zip", ["-qrX", destination, "."], {
    cwd: artifact.sourceDir,
    stdio: "inherit",
  });
};

const createSourceArchive = () => {
  ensureReleaseDir();
  execFileSync(
    "git",
    [
      "archive",
      "--format=zip",
      `--output=${path.join(releaseDir, `${prefix}-sources.zip`)}`,
      "HEAD",
    ],
    { stdio: "inherit" }
  );
};

const checksum = (filename) => {
  const hash = createHash("sha256");
  hash.update(fs.readFileSync(path.join(releaseDir, filename)));
  return hash.digest("hex");
};

const writeChecksums = () => {
  ensureReleaseDir();
  const filenames = [
    ...Object.values(artifacts).map((artifact) => artifact.filename),
    `${prefix}-sources.zip`,
  ];
  const lines = filenames.map((filename) => `${checksum(filename)}  ${filename}`);
  fs.writeFileSync(path.join(releaseDir, "SHA256SUMS.txt"), lines.join("\n") + "\n");
};

const command = process.argv[2];
const target = process.argv[3];

switch (command) {
  case "package":
    packageTarget(target);
    break;
  case "source":
    createSourceArchive();
    break;
  case "checksums":
    writeChecksums();
    break;
  default:
    throw new Error(`Unknown command: ${command}`);
}
