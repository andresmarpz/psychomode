//! The program as an agent starts it, with a stand-in for the game.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::time::Duration;
use std::{env, fs, thread};

use serde_json::{Value, json};

struct Agent {
    dir: PathBuf,
    child: Child,
    to: Option<ChildStdin>,
    from: BufReader<ChildStdout>,
}

impl Agent {
    /// Puts the program in a folder as the mod does, and starts it there.
    fn start(name: &str) -> Agent {
        let dir = env::temp_dir().join(format!("psychomode-mcp-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("scripts")).unwrap();
        let tools = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../src/main/resources/psychomode/agent-tools.json");
        fs::copy(tools, dir.join("agent-tools.json")).unwrap();
        fs::write(dir.join("scripts/api.d.ts"), "declare const player: {}").unwrap();
        let exe = dir.join("proxy.exe");
        fs::copy(env!("CARGO_BIN_EXE_psychomode-mcp"), &exe).unwrap();
        let mut child = Command::new(exe).stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
        Agent { dir, to: child.stdin.take(), from: BufReader::new(child.stdout.take().unwrap()), child }
    }
    fn say(&mut self, line: &str) {
        writeln!(self.to.as_mut().unwrap(), "{line}").unwrap();
    }
    fn hear(&mut self) -> Value {
        let mut line = String::new();
        self.from.read_line(&mut line).unwrap();
        serde_json::from_str(&line).unwrap()
    }
    fn call(&mut self, id: u32, tool: &str, arguments: Value) {
        let params = json!({ "name": tool, "arguments": arguments });
        self.say(&json!({ "jsonrpc": "2.0", "id": id, "method": "tools/call", "params": params }).to_string());
    }
}

impl Drop for Agent {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        let _ = fs::remove_dir_all(&self.dir);
    }
}

/// Answers calls: `slow` only after a while, `wrong` with an error of the protocol, others with what they asked.
fn game(dir: &Path, token: &'static str) {
    let server = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/mcp", server.local_addr().unwrap());
    fs::write(dir.join("agent.json"), json!({ "url": url, "token": "secret" }).to_string()).unwrap();
    thread::spawn(move || {
        for stream in server.incoming() {
            thread::spawn(move || {
                let mut stream = BufReader::new(stream.unwrap());
                let (mut head, mut length) = (String::new(), 0);
                while !head.ends_with("\r\n\r\n") {
                    let from = head.len();
                    stream.read_line(&mut head).unwrap();
                    if let Some(n) = head[from..].strip_prefix("Content-Length: ") {
                        length = n.trim().parse().unwrap();
                    }
                }
                let mut body = vec![0; length];
                stream.read_exact(&mut body).unwrap();
                let mut out = stream.into_inner();
                if !head.starts_with("POST /mcp ") || !head.contains(&format!("Bearer {token}\r\n")) {
                    write!(out, "HTTP/1.1 401 Unauthorized\r\nContent-length: 0\r\n\r\n").unwrap();
                    return;
                }
                let request: Value = serde_json::from_slice(&body).unwrap();
                let tool = request["params"]["name"].as_str().unwrap();
                if tool == "slow" {
                    thread::sleep(Duration::from_millis(400));
                }
                let mut answer = json!({ "jsonrpc": "2.0", "id": request["id"] });
                if tool == "wrong" {
                    answer["error"] = json!({ "code": -1, "message": "wrong" });
                } else {
                    answer["result"] = json!({ "said": request["params"]["arguments"] });
                }
                let answer = answer.to_string();
                write!(out, "HTTP/1.1 200 OK\r\nContent-length: {}\r\n\r\n{answer}", answer.len()).unwrap();
            });
        }
    });
}

#[test]
fn has_its_tools_without_the_game() {
    let mut a = Agent::start("alone");
    a.say(r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}"#);
    let hello = a.hear();
    assert_eq!((&hello["id"], &hello["jsonrpc"]), (&json!(1), &json!("2.0")));
    assert_eq!(hello["result"]["protocolVersion"], "2024-11-05");
    assert_eq!(hello["result"]["serverInfo"]["name"], "psychomode");
    a.say(r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#);
    a.say("\r");
    a.say("{ this is not json");
    assert_eq!(a.hear()["error"]["code"], -32700);
    a.say(r#"{"jsonrpc":"2.0","id":"two","method":"tools/list"}"#);
    let tools = a.hear();
    assert_eq!(tools["id"], "two");
    assert_eq!(tools["result"]["tools"][0]["name"], "docs");
    a.say(r#"{"jsonrpc":"2.0","id":3,"method":"resources/list"}"#);
    assert_eq!(a.hear()["error"]["code"], -32601);
    a.call(4, "status", json!({}));
    let status = a.hear();
    assert_eq!(status["result"]["isError"], true);
    assert_eq!(status["result"]["content"][0]["text"], "Minecraft with Psychomode is not running.");
    a.call(5, "docs", json!({}));
    let docs = a.hear();
    assert!(docs["result"]["content"][0]["text"].as_str().unwrap().ends_with("declare const player: {}"));
}

#[test]
fn passes_calls_on_and_waits_for_none_of_them() {
    let mut a = Agent::start("game");
    game(&a.dir, "secret");
    a.call(1, "slow", json!({ "text": "später" }));
    a.call(2, "quick", json!({ "n": 1 }));
    let (first, second) = (a.hear(), a.hear());
    assert_eq!((&first["id"], &first["result"]["said"]["n"]), (&json!(2), &json!(1)));
    assert_eq!((&second["id"], &second["result"]["said"]["text"]), (&json!(1), &json!("später")));
    a.call(3, "wrong", json!({}));
    assert_eq!(a.hear()["error"]["message"], "wrong");
    // What was asked is still answered when the agent has nothing more to say.
    a.call(4, "slow", json!({}));
    a.to = None;
    assert_eq!(a.hear()["id"], 4);
    assert!(a.child.wait().unwrap().success());
}

#[test]
fn says_when_the_game_refuses() {
    let mut a = Agent::start("refused");
    game(&a.dir, "another");
    a.call(1, "status", json!({}));
    let text = a.hear()["result"]["content"][0]["text"].to_string();
    assert!(text.contains("401"), "{text}");
}
