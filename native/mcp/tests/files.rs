//! The program with `--game`, with a stand-in for a game that is reached through files.

use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, SystemTime};
use std::{env, fs, thread};

use serde_json::{Value, json};

struct Agent {
    dir: PathBuf,
    child: Child,
    to: Option<ChildStdin>,
    from: BufReader<ChildStdout>,
    over: Arc<AtomicBool>,
}

impl Agent {
    /// Starts the program for a game in a folder of its own, with `home` as the player's profile.
    fn start(name: &str, home: Option<&str>) -> Agent {
        let dir = env::temp_dir().join(format!("psychomode-files-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("game")).unwrap();
        fs::create_dir_all(dir.join("elsewhere")).unwrap();
        let home = home.map_or(dir.clone(), |h| dir.join(h));
        let mut child = Command::new(env!("CARGO_BIN_EXE_psychomode-mcp"))
            .arg("--game")
            .arg(dir.join("game"))
            .env("USERPROFILE", &home)
            .env("HOME", &home)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let (to, from) = (child.stdin.take(), BufReader::new(child.stdout.take().unwrap()));
        let mut agent = Agent { dir, to, from, child, over: Arc::default() };
        // Answered only once the folders are there.
        agent.say(&json!({ "jsonrpc": "2.0", "id": 0, "method": "ping" }));
        agent.hear();
        agent
    }

    fn say(&mut self, request: &Value) {
        writeln!(self.to.as_mut().unwrap(), "{request}").unwrap();
    }

    fn hear(&mut self) -> Value {
        let mut line = String::new();
        self.from.read_line(&mut line).unwrap();
        serde_json::from_str(&line).unwrap()
    }

    /// The text of what a tool gives, all its parts.
    fn call(&mut self, tool: &str, arguments: Value) -> (bool, String) {
        let params = json!({ "name": tool, "arguments": arguments });
        self.say(&json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": params }));
        let result = self.hear()["result"].take();
        let parts = result["content"].as_array().unwrap();
        let text = parts.iter().map(|p| p["text"].as_str().unwrap()).collect::<Vec<_>>().join("\n");
        (result["isError"] == true, text)
    }

    fn hello(&self, state: &str) {
        let folder = self.dir.join("game/exports/psychomode/agent");
        fs::create_dir_all(folder.join("out")).unwrap();
        fs::write(folder.join("hello.json"), json!({ "v": 1, "state": state }).to_string()).unwrap();
    }

    /// Answers each request with the name of its tool, as the mod would.
    fn game(&self) {
        self.hello("on");
        let (game, over) = (self.dir.join("game"), self.over.clone());
        thread::spawn(move || {
            while !over.load(Ordering::Relaxed) {
                let Ok(all) = fs::read_dir(game.join("config/psychomode/agent/in")) else { break };
                for file in all.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "json")) {
                    let out = game.join("exports/psychomode/agent/out").join(file.file_name().unwrap());
                    let Ok(bytes) = fs::read(&file) else { continue };
                    if out.exists() {
                        continue;
                    }
                    let request: Value = serde_json::from_slice(&bytes).unwrap();
                    let said = format!("did {}", request["params"]["name"].as_str().unwrap());
                    let result = json!({ "content": [{ "type": "text", "text": said }] });
                    let answer = json!({ "jsonrpc": "2.0", "id": request["id"], "result": result });
                    let partly = out.with_extension("tmp");
                    fs::write(&partly, answer.to_string()).unwrap();
                    fs::rename(partly, out).unwrap();
                }
                thread::sleep(Duration::from_millis(5));
            }
        });
    }

    /// A game that takes one request and leaves what becomes of it to `then`, which gets where the answer belongs.
    fn takes(&self, then: impl FnOnce(PathBuf, PathBuf, Value) + Send + 'static) {
        self.hello("on");
        let game = self.dir.join("game");
        thread::spawn(move || {
            loop {
                let all = fs::read_dir(game.join("config/psychomode/agent/in")).unwrap();
                let asked = all.flatten().map(|e| e.path()).find(|p| p.extension().is_some_and(|e| e == "json"));
                if let Some(asked) = asked {
                    let request: Value = serde_json::from_slice(&fs::read(&asked).unwrap()).unwrap();
                    let folder = game.join("exports/psychomode/agent");
                    let out = folder.join("out").join(asked.file_name().unwrap());
                    let answer = json!({ "jsonrpc": "2.0", "id": request["id"],
                        "result": { "content": [{ "type": "text", "text": "done" }] } });
                    return then(out, folder.join("hello.json"), answer);
                }
                thread::sleep(Duration::from_millis(5));
            }
        });
    }

    fn files(&self, folder: &str) -> usize {
        fs::read_dir(self.dir.join("game").join(folder)).map_or(0, |all| all.count())
    }
}

impl Drop for Agent {
    fn drop(&mut self) {
        self.over.store(true, Ordering::Relaxed);
        let _ = self.child.kill();
        let _ = self.child.wait();
        let _ = fs::remove_dir_all(&self.dir);
    }
}

#[test]
fn a_closed_game_one_with_agents_off_and_a_running_one_are_told_apart() {
    let mut agent = Agent::start("states", None);
    assert_eq!(agent.call("status", json!({})), (true, "Minecraft with Psychomode is not running.".into()));
    agent.hello("off");
    let (error, text) = agent.call("status", json!({}));
    assert!(error && text.contains("/psycho agents on"), "{text}");
    agent.hello("closed");
    assert_eq!(agent.call("status", json!({})).1, "Minecraft with Psychomode is not running.");
    agent.game();
    assert_eq!(agent.call("status", json!({})), (false, "did status".into()));
}

#[test]
fn a_call_goes_through_files_and_leaves_none() {
    let mut agent = Agent::start("round", None);
    agent.game();
    for _ in 0..3 {
        assert_eq!(agent.call("run", json!({ "code": "1" })), (false, "did run".into()));
    }
    assert_eq!(agent.files("config/psychomode/agent/in"), 0);
    assert_eq!(agent.files("exports/psychomode/agent/out"), 0);
}

/// Makes a file look as if it had been written so many seconds ago.
fn aged(file: &Path, seconds: u64) {
    let then = SystemTime::now() - Duration::from_secs(seconds);
    fs::File::options().write(true).open(file).unwrap().set_modified(then).unwrap();
}

#[test]
fn a_game_that_hangs_for_a_while_still_gets_its_answer_back() {
    let mut agent = Agent::start("hangs", None);
    agent.takes(|out, hello, answer| {
        aged(&hello, 20);
        thread::sleep(Duration::from_millis(2500));
        fs::write(out, answer.to_string()).unwrap();
    });
    assert_eq!(agent.call("run", json!({ "code": "1" })), (false, "done".into()));
}

#[test]
fn an_answer_that_can_not_be_read_at_once_is_read_again() {
    let mut agent = Agent::start("half", None);
    agent.takes(|out, _, answer| {
        let whole = answer.to_string();
        fs::write(&out, &whole[..whole.len() / 2]).unwrap();
        thread::sleep(Duration::from_millis(300));
        fs::write(out, whole).unwrap();
    });
    assert_eq!(agent.call("run", json!({ "code": "1" })), (false, "done".into()));
}

#[test]
fn a_game_lost_after_a_request_says_that_the_script_may_still_run() {
    let mut agent = Agent::start("lost", None);
    agent.takes(|_, hello, _| aged(&hello, 40));
    let (error, text) = agent.call("run", json!({ "code": "1" }));
    assert!(error && text.contains("may still run") && text.contains("Call status"), "{text}");
    assert_eq!(agent.files("config/psychomode/agent/in"), 0);
}

#[test]
fn docs_and_tools_are_there_without_a_game() {
    let mut agent = Agent::start("docs", None);
    let (error, text) = agent.call("docs", json!({}));
    assert!(!error && text.contains("declare"), "{}", &text[..200.min(text.len())]);
    assert!(text.starts_with("// ON MARROW"));
    assert!(agent.call("docs", json!({ "search": "survey" })).1.starts_with("// ON MARROW"));
    assert!(!agent.call("docs", json!({ "search": "sleep(" })).1.contains("ON MARROW"));
    assert!(agent.call("docs", json!({ "search": "zzzznothing" })).1.starts_with("Nothing about"));
    agent.say(&json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" }));
    let tools = agent.hear();
    let names: Vec<&str> = tools["result"]["tools"].as_array().unwrap().iter().filter_map(|t| t["name"].as_str()).collect();
    assert_eq!(names, ["docs", "run", "status", "answer", "stop"]);
}

#[test]
fn a_game_outside_the_profile_is_warned_about_in_its_status() {
    let mut agent = Agent::start("outside", Some("elsewhere"));
    agent.game();
    let (_, status) = agent.call("status", json!({}));
    assert!(status.contains("outside your user profile"), "{status}");
    assert_eq!(agent.call("run", json!({ "code": "1" })).1, "did run");
}
