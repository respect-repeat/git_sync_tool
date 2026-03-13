const express = require("express")
const { execSync } = require("child_process")
const fs = require("fs")
const path = require("path")
const crypto = require("crypto")
const os = require("os")

const app = express()

app.use(express.json())
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*")
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
  res.setHeader("Access-Control-Allow-Headers", "Content-Type")
  if (req.method === "OPTIONS") return res.sendStatus(204)
  next()
})

// Runtime data location (dev: project dir, prod: install dir)
const DATA_DIR =
  process.env.NODE_ENV === "development"
    ? __dirname
    : path.dirname(process.execPath)
const HISTORY_FILE = path.join(DATA_DIR, "history.json")
const BASE_DIR = path.join(DATA_DIR, ".sync-bases")
const ZIP_DIR = path.join(DATA_DIR, "sync-zips")
const LOG_DIR = path.join(DATA_DIR, "logs")
const ERROR_LOG = path.join(LOG_DIR, "error.log")

function run(cmd, cwd) {
  return execSync(cmd, { cwd }).toString().trim()
}

// Lightweight JSONL error log for production diagnostics
function logError(err, context = {}) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true })
    const payload = {
      time: new Date().toISOString(),
      message: err?.message || String(err),
      stack: err?.stack || null,
      context,
    }
    fs.appendFileSync(ERROR_LOG, JSON.stringify(payload) + os.EOL)
  } catch (_) {}
}

function ensureRepo(repo) {
  if (!repo) throw new Error("Repo path is required")
  if (!fs.existsSync(repo)) throw new Error("Repo path does not exist")
  if (!fs.existsSync(path.join(repo, ".git"))) throw new Error("Not a git repository")
}

// Ensure target path exists and is a directory
function ensureDest(dest) {
  if (!dest) throw new Error("Target path is required")
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true })
    return
  }
  const stat = fs.statSync(dest)
  if (!stat.isDirectory()) {
    throw new Error("Target path is not a directory")
  }
}

function baseFileForRepo(repo) {
  fs.mkdirSync(BASE_DIR, { recursive: true })
  const hash = crypto.createHash("sha1").update(repo).digest("hex")
  return path.join(BASE_DIR, `${hash}.txt`)
}

// Read full commit history (for search/filter on client)
function getCommits(repo) {
  ensureRepo(repo)

  const log = run("git log --oneline", repo)

  return log.split("\n").map(l => {

    const [id, ...msg] = l.split(" ")

    return { id, msg: msg.join(" ") }

  })
}

function getBranch(repo) {
  ensureRepo(repo)
  return run("git rev-parse --abbrev-ref HEAD", repo)
}

// Diff between base and HEAD
function getDiff(repo, base) {
  ensureRepo(repo)

  const out = run(`git diff --name-status ${base} HEAD`, repo)

  if (!out) return []

  return out.split("\n").map(line => {

    const [type, file] = line.split(/\s+/)

    return { type, file }

  })
}

function copyFiles(repo, dest, files) {

  ensureRepo(repo)
  ensureDest(dest)

  files.forEach(f => {

    if (f.type === "D") return

    const src = path.join(repo, f.file)
    const target = path.join(dest, f.file)

    if (!fs.existsSync(src)) return

    const targetDir = path.dirname(target)
    fs.mkdirSync(targetDir, { recursive: true })
    fs.copyFileSync(src, target)

  })
}

// Detect file/dir conflicts before overwrite
function getConflicts(repo, dest, files) {
  const conflicts = []
  const repoName = path.basename(repo)
  const targetRoot = path.join(dest, repoName)

  files.forEach(f => {
    if (f.type === "D") return
    const target = path.join(targetRoot, f.file)
    const targetDir = path.dirname(target)

    if (fs.existsSync(targetDir) && !fs.statSync(targetDir).isDirectory()) {
      conflicts.push({ path: targetDir, type: "parent_is_file" })
    }
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
      conflicts.push({ path: target, type: "target_is_dir" })
    }
  })

  return conflicts
}

function zipFolder(folderPath) {
  // Deprecated: compression disabled by requirement
  return folderPath
}

// Read sync history (best-effort)
function readHistory() {

  if (!fs.existsSync(HISTORY_FILE)) return []

  const raw = fs.readFileSync(HISTORY_FILE).toString().trim()
  if (!raw) return []

  try {
    return JSON.parse(raw)
  } catch (err) {
    return []
  }

}

function saveHistory(item) {

  const list = readHistory()

  list.unshift(item)

  fs.writeFileSync(HISTORY_FILE, JSON.stringify(list, null, 2))

}

function readBase(repo) {

  ensureRepo(repo)

  const file = baseFileForRepo(repo)
  if (fs.existsSync(file)) return fs.readFileSync(file).toString().trim()

  return run("git rev-list --max-parents=0 HEAD", repo)

}

function saveBase(repo, commit) {
  const file = baseFileForRepo(repo)
  fs.writeFileSync(file, commit)
}

app.post("/commits", (req, res) => {
  try {
    const { repo } = req.body
    res.json(getCommits(repo))
  } catch (err) {
    logError(err, { route: "/commits" })
    res.status(400).json({ error: err.message })
  }
})

app.post("/branch", (req, res) => {
  try {
    const { repo } = req.body
    res.json({ branch: getBranch(repo) })
  } catch (err) {
    logError(err, { route: "/branch" })
    res.status(400).json({ error: err.message })
  }
})

app.post("/preview", (req, res) => {
  try {
    const { repo, base } = req.body
    const realBase = base || readBase(repo)
    const diff = getDiff(repo, realBase)
    const commits = run(`git log --oneline ${realBase}..HEAD`, repo)
    res.json({ diff, commits })
  } catch (err) {
    logError(err, { route: "/preview" })
    res.status(400).json({ error: err.message })
  }
})

app.post("/sync", (req, res) => {
  try {
    const { repo, base, dest, allowDelete } = req.body
    const realBase = base || readBase(repo)
    const diff = getDiff(repo, realBase)
    const repoName = path.basename(repo)
    const target = path.join(dest, repoName)

    // Return conflicts first; require explicit confirmation to delete
    const conflicts = getConflicts(repo, dest, diff)
    if (conflicts.length > 0 && !allowDelete) {
      return res.status(409).json({ error: "conflicts", conflicts })
    }

    if (allowDelete && conflicts.length > 0) {
      conflicts.forEach(c => {
        if (fs.existsSync(c.path)) {
          fs.rmSync(c.path, { recursive: true, force: true })
        }
      })
    }

    copyFiles(repo, target, diff)
    const head = run("git rev-parse HEAD", repo)
    saveBase(repo, head)
    saveHistory({
      time: new Date().toISOString(),
      base: realBase,
      head,
      fileCount: diff.length,
      target
    })
    res.json({ diff })
  } catch (err) {
    logError(err, { route: "/sync" })
    res.status(400).json({ error: err.message })
  }
})

app.get("/history", (req, res) => {
  try {
    res.json(readHistory())
  } catch (err) {
    logError(err, { route: "/history" })
    res.status(400).json({ error: err.message })
  }
})

// Start API server with fallback port when occupied
function startServer(preferredPort = 3210) {
  return new Promise((resolve, reject) => {
    const tryListen = (port) => {
      const server = app.listen(port, () => {
        const actualPort = server.address().port
        resolve({ server, port: actualPort })
      })
      server.on("error", (err) => {
        if (err.code === "EADDRINUSE" && port !== 0) {
          server.close(() => tryListen(0))
        } else {
          reject(err)
        }
      })
    }
    tryListen(preferredPort)
  })
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}

module.exports = { startServer }
