//! Connects an AI agent to Psychomode over standard input and output. The mod itself is an MCP server; this stands in
//! between, so that the agent has its tools also before the game is started and after it is restarted.
//!
//! It lies in the `psychomode` folder of the game, beside the files it reads. With `--game <folder>` it may lie
//! anywhere, and reaches a game on Marrow, which has no port, through files (`files.rs`).
//!
//! It speaks the protocol from `initialize` on, and beside it the one of 2026-07-28, which has no such start: there each
//! request names its version. Only that one has events.

mod events;
mod files;

use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::time::Duration;
use std::{env, fs, process, thread};

use serde_json::{Value, json};

const NOT_RUNNING: &str = "Minecraft with Psychomode is not running.";
/// The newer protocol, and where a request names it.
const MODERN: &str = "2026-07-28";
const VERSION: &str = "io.modelcontextprotocol/protocolVersion";

fn main() {
    let exe = env::current_exe().unwrap_or_default();
    let mut args = env::args_os().skip(1);
    let game = args.find(|a| a == "--game").and_then(|_| args.next()).map(PathBuf::from);
    let mod_folder = game.as_ref().map(|game| game.join("psychomode"));
    let here = mod_folder.as_deref().unwrap_or(exe.parent().unwrap_or(Path::new(".")));
    // The mod for Fabric leaves agent.json there, and then the game has a port.
    let known = match &game {
        Some(game) if !here.join("agent.json").is_file() => files::open(game),
        _ => read(&here.join("agent-tools.json")),
    };
    let known = match known {
        Ok(known) => known,
        Err(error) => {
            eprintln!("agent-tools.json, which Psychomode writes beside this program, can't be read: {error}");
            process::exit(1);
        }
    };
    thread::scope(|calls| {
        for line in io::stdin().lock().split(b'\n') {
            let Ok(line) = line else { break };
            if line.trim_ascii().is_empty() {
                continue;
            }
            let Ok(request) = serde_json::from_slice::<Value>(&line) else {
                send(Value::Null, json!({ "error": { "code": -32700, "message": "that is not JSON" } }));
                continue;
            };
            // One without an id wants no answer.
            let Some(id) = request.get("id").cloned() else {
                if request["method"] == "notifications/cancelled" {
                    events::cancel(&request["params"]["requestId"]);
                }
                continue;
            };
            let method = request["method"].as_str().unwrap_or_default();
            if let Some(version) = request["params"]["_meta"].get(VERSION) {
                if version != MODERN {
                    let data = json!({ "supported": [MODERN], "requested": version });
                    send(id, json!({ "error": { "code": -32022, "message": "that version is not supported", "data": data } }));
                    continue;
                }
                let about = &known["initialize"];
                let whole = |result| modern(result, about);
                match method {
                    "server/discover" => {
                        let mut can = about["capabilities"].clone();
                        can["extensions"] = json!({ events::EXTENSION: {} });
                        let versions = json!([MODERN]);
                        send(id, whole(json!({ "supportedVersions": versions, "capabilities": can, "instructions": about["instructions"] })));
                    }
                    "tools/list" => send(id, whole(json!({ "tools": known["tools"] }))),
                    "tools/call" => drop(calls.spawn(move || {
                        let mut answer = call(here, &request);
                        if answer["result"].is_object() {
                            answer = modern(answer["result"].take(), about);
                        }
                        send(id, answer);
                    })),
                    "events/list" => send(id, whole(json!({ "events": known["events"].as_array().cloned().unwrap_or_default() }))),
                    "events/stream" if known["events"].as_array().is_some_and(|all| all.iter().any(|e| e["name"] == request["params"]["name"])) => {
                        events::open(here, id, &request["params"]);
                    }
                    "events/stream" => send(id, json!({ "error": { "code": -32023, "message": "there is no such event" } })),
                    other => send(id, json!({ "error": { "code": -32601, "message": format!("no method {other}") } })),
                }
                continue;
            }
            match method {
                "initialize" => {
                    let mut result = known["initialize"].clone();
                    if let Some(version) = request["params"].get("protocolVersion") {
                        result["protocolVersion"] = version.clone();
                    }
                    send(id, json!({ "result": result }));
                }
                "ping" => send(id, json!({ "result": {} })),
                "tools/list" => send(id, json!({ "result": { "tools": known["tools"] } })),
                // A script may run for minutes, and its status is asked for meanwhile.
                "tools/call" => drop(calls.spawn(move || send(id, call(here, &request)))),
                other => send(id, json!({ "error": { "code": -32601, "message": format!("no method {other}") } })),
            }
        }
    });
}

/// A result as the newer protocol wants it. Its lists are never kept, as another version of the mod has others.
fn modern(mut result: Value, about: &Value) -> Value {
    result["resultType"] = "complete".into();
    result["ttlMs"] = 0.into();
    result["cacheScope"] = "private".into();
    result["_meta"]["io.modelcontextprotocol/serverInfo"] = about["serverInfo"].clone();
    json!({ "result": result })
}

fn send(id: Value, mut body: Value) {
    body["jsonrpc"] = "2.0".into();
    body["id"] = id;
    write(&body);
}

fn write(body: &Value) {
    let mut out = io::stdout().lock();
    // When nobody reads it any more there is nobody to tell.
    let _ = writeln!(out, "{body}").and_then(|()| out.flush());
}

fn read(file: &Path) -> io::Result<Value> {
    Ok(serde_json::from_slice(&fs::read(file)?)?)
}

/// What the game answers, without the id; or why it does not.
fn call(here: &Path, request: &Value) -> Value {
    let error = match ask(here, request, None) {
        Ok(mut answer) => {
            let part = if answer.get("error").is_some() { "error" } else { "result" };
            return json!({ part: answer[part].take() });
        }
        Err(error) => error,
    };
    let off = matches!(error.kind(), io::ErrorKind::ConnectionRefused | io::ErrorKind::NotFound);
    let params = &request["params"];
    let everything = params["arguments"].as_object().is_none_or(|a| a.is_empty());
    if off && params["name"] == "docs" && everything
        && let Ok(docs) = fs::read_to_string(here.join("scripts/api.d.ts"))
    {
        let note = format!("// {NOT_RUNNING} What libraries such as lib.ts export is added here once it does.\n\n");
        return json!({ "result": { "content": [{ "type": "text", "text": note + &docs }] } });
    }
    let why = if off {
        NOT_RUNNING.into()
    } else if error.kind() == io::ErrorKind::PermissionDenied && files::GAME.get().is_some() {
        error.to_string()
    } else {
        format!("The game can't be reached: {error}")
    };
    json!({ "result": { "isError": true, "content": [{ "type": "text", "text": why }] } })
}

/// Waits for ever without `patience`: a script may run for minutes.
fn ask(here: &Path, request: &Value, patience: Option<Duration>) -> io::Result<Value> {
    if let Some(game) = files::GAME.get() {
        return game.ask(request, patience);
    }
    // Read every time: another start of the game may have another port.
    let agent = read(&here.join("agent.json"))?;
    let (Some(url), Some(token)) = (agent["url"].as_str(), agent["token"].as_str()) else {
        return Err(io::Error::other("agent.json is damaged"));
    };
    let (host, path) = url.trim_start_matches("http://").split_once('/').unwrap_or((url, ""));
    let body = request.to_string();
    let mut game = TcpStream::connect(host)?;
    game.set_read_timeout(patience)?;
    write!(
        game,
        "POST /{path} HTTP/1.1\r\nHost: {host}\r\nAuthorization: Bearer {token}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )?;
    let mut answer = BufReader::new(game);
    let mut line = String::new();
    answer.read_line(&mut line)?;
    let status = line.split(' ').nth(1).unwrap_or_default().to_owned();
    let mut length = 0;
    loop {
        line.clear();
        if answer.read_line(&mut line)? == 0 || line.trim().is_empty() {
            break;
        }
        if let Some((name, value)) = line.split_once(':')
            && name.eq_ignore_ascii_case("content-length")
        {
            length = value.trim().parse().map_err(io::Error::other)?;
        }
    }
    if status != "200" {
        return Err(io::Error::other(format!("it answered {status}")));
    }
    let mut body = Vec::new();
    answer.take(length).read_to_end(&mut body)?;
    Ok(serde_json::from_slice(&body)?)
}
