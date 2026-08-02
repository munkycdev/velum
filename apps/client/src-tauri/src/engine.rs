//! Engine lifecycle supervision.
//!
//! The engine is a user-level background service, not a Tauri sidecar: MCP
//! stdio proxies and scheduled jobs need it whether or not the client is open
//! (TechnicalDesign.md). So the client's job is to *check* and, if necessary,
//! *start* — never to own it, and never to stop it on exit.

use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use serde::Serialize;

/// Where the engine listens. The port is fixed so an already-running engine,
/// started by the service registration rather than by us, is discoverable.
pub const ENGINE_PORT: u16 = 4317;

/// The private Node runtime shipped beside the engine bundle.
#[cfg(target_os = "windows")]
const RUNTIME_NAME: &str = "velum-engine.exe";
#[cfg(not(target_os = "windows"))]
const RUNTIME_NAME: &str = "velum-engine";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineConnection {
    pub base_url: String,
    pub auth_token: String,
}

#[derive(Debug)]
pub enum EngineError {
    NoInstance(PathBuf),
    NoToken(PathBuf),
    Spawn(String),
    Unreachable,
}

impl std::fmt::Display for EngineError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NoInstance(path) => write!(
                f,
                "no Velum instance at {} — run `velum init` there first",
                path.display()
            ),
            Self::NoToken(path) => write!(
                f,
                "the engine has not written its auth token yet ({})",
                path.display()
            ),
            Self::Spawn(message) => write!(f, "could not start the engine: {message}"),
            Self::Unreachable => write!(f, "the engine did not become reachable"),
        }
    }
}

/// The instance directory: `$VELUM_INSTANCE`, else `~/.velum`.
pub fn instance_dir() -> PathBuf {
    if let Ok(dir) = std::env::var("VELUM_INSTANCE") {
        return PathBuf::from(dir);
    }
    dirs_home().join(".velum")
}

fn dirs_home() -> PathBuf {
    #[cfg(target_os = "windows")]
    let home = std::env::var("USERPROFILE");
    #[cfg(not(target_os = "windows"))]
    let home = std::env::var("HOME");
    PathBuf::from(home.unwrap_or_else(|_| ".".to_string()))
}

fn is_healthy(port: u16) -> bool {
    // A TCP connect is enough to know something is listening; the API's own
    // auth check is what decides whether we can actually talk to it.
    std::net::TcpStream::connect_timeout(
        &format!("127.0.0.1:{port}").parse().expect("valid socket address"),
        Duration::from_millis(250),
    )
    .is_ok()
}

fn read_token(instance: &Path) -> Result<String, EngineError> {
    let path = instance.join("auth-token");
    std::fs::read_to_string(&path)
        .map(|token| token.trim().to_string())
        .map_err(|_| EngineError::NoToken(path))
}

/// Check the engine at launch and start it if absent, then hand the client
/// its connection.
pub fn ensure_running() -> Result<EngineConnection, EngineError> {
    let instance = instance_dir();
    if !instance.join("velum.json").exists() {
        return Err(EngineError::NoInstance(instance));
    }

    if !is_healthy(ENGINE_PORT) {
        spawn_engine(&instance)?;
        let deadline = Instant::now() + Duration::from_secs(15);
        while Instant::now() < deadline && !is_healthy(ENGINE_PORT) {
            std::thread::sleep(Duration::from_millis(200));
        }
        if !is_healthy(ENGINE_PORT) {
            return Err(EngineError::Unreachable);
        }
    }

    Ok(EngineConnection {
        base_url: format!("http://127.0.0.1:{ENGINE_PORT}"),
        auth_token: read_token(&instance)?,
    })
}

/// Start the bundled engine detached, so it outlives this window.
///
/// The runtime is ours: a private copy of Node shipped in the bundle, not
/// whatever `node` happens to be on the user's PATH — a packaged Velum must
/// work on a machine that has never had Node installed.
fn spawn_engine(instance: &Path) -> Result<(), EngineError> {
    let engine = engine_dir().ok_or_else(|| {
        EngineError::Spawn("the bundled engine was not found next to the app".to_string())
    })?;

    let mut command = Command::new(engine.join(RUNTIME_NAME));
    command
        .arg(engine.join("engine.cjs"))
        .arg("serve")
        .arg(instance)
        .arg("--port")
        .arg(ENGINE_PORT.to_string())
        // A bundled engine cannot find these by walking a package tree.
        .env("VELUM_MIGRATIONS", engine.join("migrations"))
        .env("VELUM_SQLITE_BINDING", engine.join("better_sqlite3.node"))
        // The Agent SDK's JavaScript ships here; the Claude Code executable it
        // drives is the user's own (see src/ingest/claude-code.ts).
        .env("NODE_PATH", engine.join("agent-sdk").join("node_modules"))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        // CREATE_NO_WINDOW | DETACHED_PROCESS: no console flash, and the
        // engine keeps running when the client closes.
        command.creation_flags(0x0800_0000 | 0x0000_0008);
    }

    command
        .spawn()
        .map(|_| ())
        .map_err(|error| EngineError::Spawn(error.to_string()))
}

/// The bundled engine directory, wherever this platform puts resources.
fn engine_dir() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    for candidate in [
        dir.join("engine"),
        dir.join("resources").join("engine"),
        // macOS bundle layout: Velum.app/Contents/Resources/engine
        dir.join("..").join("Resources").join("engine"),
    ] {
        if candidate.join("engine.cjs").exists() {
            return Some(candidate);
        }
    }
    None
}
