//! Reaching a game that has no port: requests and answers are files in its folder, as the mod for Marrow has them
//! (docs/MARROW-AGENTS.md). The JSON in them is what would otherwise go over HTTP.
//!
//! A request goes to `config/psychomode/agent/in/`, its answer comes to `exports/psychomode/agent/out/` under the same
//! name. The game rewrites `exports/psychomode/agent/hello.json` every few seconds, which tells a game that is closed,
//! one with agents off and one that is only busy apart at once.

use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use std::{env, fs, process, thread};

use serde_json::{Value, json};

pub const OFF: &str = "Agents are off in the game. The player turns them on by typing /psycho agents on.";

/// The life sign is written every 2 seconds: with one this old nothing is sent.
const STALE: Duration = Duration::from_secs(8);
/// A game that loads a world or builds something big writes none for longer. While an answer is waited for, only a
/// life sign this old says that the game is gone.
const HUNG: Duration = Duration::from_secs(30);
/// Windows may refuse to read a file for a moment, as while a virus scanner looks at it.
const PATIENT_READ: Duration = Duration::from_secs(1);
const LOOK: Duration = Duration::from_millis(10);
/// The longest a call of a tool waits: a script is waited for no longer than 300 seconds.
const LONGEST: Duration = Duration::from_secs(330);
/// Files this old were left by a program that is gone.
const LEFT_OVER: Duration = Duration::from_secs(3600);
/// What the mod for Marrow can do so far.
const TOOLS: [&str; 5] = ["docs", "run", "status", "answer", "stop"];

const DEFINITIONS: &str = include_str!("../../../src/main/resources/psychomode/agent-tools.json");
const DOCS: &str = include_str!("../../../src/main/resources/psychomode/api.d.ts");
/// Goes before the documentation, which is that of the Fabric mod.
const ON_MARROW: &str = "\
// ON MARROW some of what follows is missing. These throw NotThere: player.wake, player.write, inventory.create,
// world.survey, world.biome, world.players, schematic.save, and java (internals).
// Less than described: world.time only in the overworld; item and block tags and recipes that are not unlocked may be
// unknown; no creative inventory; ui.status is shown nowhere. Code is not type-checked before it runs.

";
/// What a part of the documentation says when it is about one of those.
const MISSING: [&str; 9] =
    ["wake(", "write(", "create(", "survey(", "biome(", "players(", "save(", "time(", "java."];

/// Set when the program reaches its game through files.
pub static GAME: OnceLock<Game> = OnceLock::new();

pub struct Game {
    requests: PathBuf,
    answers: PathBuf,
    hello: PathBuf,
    /// Why other accounts of this computer may be able to use the game, or nothing.
    warning: Option<String>,
    name: String,
    number: AtomicU64,
}

/// Sets up the game in this folder, and gives what `agent-tools.json` would.
pub fn open(game: &Path) -> io::Result<Value> {
    if !game.is_dir() {
        return Err(io::Error::new(ErrorKind::NotFound, format!("there is no folder {}", game.display())));
    }
    let requests = game.join("config/psychomode/agent/in");
    let exports = game.join("exports/psychomode/agent");
    // The game starts to write its life sign once this is there.
    fs::create_dir_all(&requests)?;
    let answers = exports.join("out");
    for folder in [&requests, &answers] {
        clear(folder);
    }
    let since = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64;
    let name = format!("p{}-{}", base36(process::id().into()), base36(since));
    let warning = outside_profile(game);
    let hello = exports.join("hello.json");
    let _ = GAME.set(Game { requests, answers, hello, warning, name, number: AtomicU64::new(1) });
    let mut known: Value = serde_json::from_str(&DEFINITIONS.replace("@version@", env!("CARGO_PKG_VERSION")))?;
    if let Some(tools) = known["tools"].as_array_mut() {
        tools.retain(|tool| tool["name"].as_str().is_some_and(|name| TOOLS.contains(&name)));
    }
    Ok(known)
}

fn base36(mut n: u64) -> String {
    let mut digits = Vec::new();
    loop {
        digits.push(char::from_digit((n % 36) as u32, 36).unwrap_or('0'));
        n /= 36;
        if n == 0 {
            return digits.iter().rev().collect();
        }
    }
}

fn age(file: &Path) -> io::Result<Duration> {
    Ok(fs::metadata(file)?.modified()?.elapsed().unwrap_or_default())
}

fn clear(folder: &Path) {
    let Ok(all) = fs::read_dir(folder) else { return };
    for file in all.flatten().map(|entry| entry.path()) {
        if age(&file).is_ok_and(|age| age > LEFT_OVER) {
            let _ = fs::remove_file(file);
        }
    }
}

/// A folder of the player's profile is theirs alone; elsewhere Windows often lets every account write.
fn outside_profile(game: &Path) -> Option<String> {
    let home = env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })?;
    let (game, home) = (fs::canonicalize(game).ok()?, fs::canonicalize(home).ok()?);
    (!game.starts_with(home)).then(|| {
        "Warning: the game's folder is outside your user profile. Other accounts of this computer may be able to \
         control the character while agents are on."
            .into()
    })
}

impl Game {
    /// The state of a game that runs, or an error that says which of the two it is not. A life sign older than
    /// `stale` is of a game that is gone.
    fn alive(&self, stale: Duration) -> io::Result<Value> {
        let gone = || io::Error::new(ErrorKind::NotFound, "the game is not running");
        if age(&self.hello).map_err(|_| gone())? > stale {
            return Err(gone());
        }
        let hello = read(&self.hello).map_err(|_| gone())?;
        match hello["state"].as_str() {
            Some("on") => Ok(hello),
            Some("off") => Err(io::Error::new(ErrorKind::PermissionDenied, OFF)),
            _ => Err(gone()),
        }
    }

    pub fn ask(&self, request: &Value, patience: Option<Duration>) -> io::Result<Value> {
        let tool = (request["method"] == "tools/call").then(|| request["params"]["name"].as_str()).flatten();
        if tool == Some("docs") {
            return Ok(docs(&request["params"]["arguments"]));
        }
        let hello = self.alive(STALE)?;
        let file = format!("{}-{}.json", self.name, self.number.fetch_add(1, Ordering::Relaxed));
        let (asked, answered) = (self.requests.join(&file), self.answers.join(&file));
        // Renamed into place, so that the game never reads half of it.
        let partly = asked.with_extension("tmp");
        fs::create_dir_all(&self.requests)?;
        fs::write(&partly, request.to_string())?;
        fs::rename(&partly, &asked)?;
        let answer = self.wait(&answered, patience.unwrap_or(LONGEST));
        let _ = fs::remove_file(&asked);
        let _ = fs::remove_file(&answered);
        let mut answer = match answer {
            Ok(answer) => answer,
            // The game may well have it: an agent that only hears of a failure would start the same job again.
            Err(error) if tool.is_some() => return Ok(lost(&error)),
            Err(error) => return Err(error),
        };
        if tool == Some("status")
            && let Some(parts) = answer["result"]["content"].as_array_mut()
        {
            let full = (hello["full"] == true).then_some(
                "Warning: the game could not write an answer, as its export folder is full. Delete \
                 exports/psychomode in the game's folder.",
            );
            for text in self.warning.as_deref().into_iter().chain(full) {
                parts.push(json!({ "type": "text", "text": text }));
            }
        }
        Ok(answer)
    }

    fn wait(&self, answered: &Path, patience: Duration) -> io::Result<Value> {
        let from = Instant::now();
        let mut looked = Instant::now();
        loop {
            if answered.is_file() {
                return read(answered);
            }
            if from.elapsed() > patience {
                return Err(io::Error::new(ErrorKind::TimedOut, "the game runs but did not answer in time"));
            }
            if looked.elapsed() > Duration::from_secs(1) {
                self.alive(HUNG)?;
                looked = Instant::now();
            }
            thread::sleep(LOOK);
        }
    }
}

/// Reads JSON, trying again for a moment when that fails.
fn read(file: &Path) -> io::Result<Value> {
    let from = Instant::now();
    loop {
        match crate::read(file) {
            Err(_) if from.elapsed() < PATIENT_READ => thread::sleep(LOOK),
            other => return other,
        }
    }
}

/// What a tool gives when its request was sent and no answer came.
fn lost(error: &io::Error) -> Value {
    let why = match error.kind() {
        ErrorKind::NotFound => format!("The game gave no sign of life for {} s, or closed.", HUNG.as_secs()),
        _ => format!("No answer: {error}."),
    };
    let text = format!(
        "{why} The request had been sent, so a script may still run in the game. Call status before you run anything \
         again."
    );
    json!({ "result": { "isError": true, "content": [{ "type": "text", "text": text }] } })
}

/// The documentation is in this program, so it is there also without a game.
fn docs(arguments: &Value) -> Value {
    let text = if arguments["script"].is_string() {
        "The code of saved scripts can't be read yet on Marrow.".into()
    } else {
        match arguments["search"].as_str().map(str::to_lowercase) {
            Some(word) if !word.trim().is_empty() => {
                let parts: Vec<&str> = DOCS.split("\n\n").filter(|p| p.to_lowercase().contains(&word)).collect();
                if parts.is_empty() {
                    format!("Nothing about \"{word}\". Call docs without search for everything.")
                } else {
                    let found = parts.join("\n\n");
                    let missing = MISSING.iter().any(|name| found.contains(name) || name.starts_with(&word));
                    if missing { format!("{ON_MARROW}{found}") } else { found }
                }
            }
            _ => format!("{ON_MARROW}{DOCS}"),
        }
    };
    json!({ "result": { "content": [{ "type": "text", "text": text }] } })
}
