//! Events that wake an agent: MCP's Events extension, which is a beta. The game keeps them and decides what goes out and
//! when; here they are only fetched and passed on, and the stream is kept alive while no game runs.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, LazyLock, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use serde_json::{Value, json};

pub const EXTENSION: &str = "io.modelcontextprotocol/events";
const SUBSCRIPTION: &str = "io.modelcontextprotocol/subscriptionId";

/// The agent is told to expect a sign of life this often. It gives up after three without one.
const HEARTBEAT: Duration = Duration::from_secs(30);
/// How long the game may keep a request for events, in seconds, and how long it is waited for.
const WAIT: u64 = 15;
const PATIENCE: Duration = Duration::from_secs(WAIT + 10);
/// Between two looks whether the game has started.
const PAUSE: Duration = Duration::from_secs(2);

/// The streams that are open, by the id of their request, and whether they were called off.
static OPEN: LazyLock<Mutex<HashMap<String, Arc<AtomicBool>>>> = LazyLock::new(Mutex::default);
static WATCHES: AtomicU64 = AtomicU64::new(0);

/// Opens a stream that lasts until it is called off or this program ends. Nobody waits for its thread.
pub fn open(here: &Path, id: Value, params: &Value) {
    let off = Arc::new(AtomicBool::new(false));
    OPEN.lock().unwrap().insert(id.to_string(), off.clone());
    let watch = format!("{}-{}", std::process::id(), WATCHES.fetch_add(1, Ordering::Relaxed));
    let stream = Stream { here: here.into(), id, watch, name: params["name"].clone(), kinds: params["arguments"]["kinds"].clone(), off };
    let from = params["cursor"].clone();
    thread::spawn(move || stream.run(from));
}

pub fn cancel(id: &Value) {
    if let Some(off) = OPEN.lock().unwrap().remove(&id.to_string()) {
        off.store(true, Ordering::Relaxed);
    }
}

struct Stream {
    here: PathBuf,
    id: Value,
    /// Tells the game's readers apart, so that each event goes to one of them.
    watch: String,
    name: Value,
    kinds: Value,
    off: Arc<AtomicBool>,
}

impl Stream {
    fn run(self, from: Value) {
        // Only one from now has to ask where that is; another could get an event before it is open. With no game yet, all
        // that the next one has is new, which an empty cursor says.
        let mut cursor = match from {
            Value::Null => self.fetch(&from, 0).map_or("".into(), |first| first["cursor"].clone()),
            from => from,
        };
        self.tell("active", json!({ "cursor": cursor, "truncated": false, "heartbeatMs": HEARTBEAT.as_millis() as u64 }));
        let mut told = Instant::now();
        loop {
            let news = self.fetch(&cursor, WAIT);
            // One that comes after the end is not passed on, and as nobody asks for the next, the game gives it to another.
            if self.off.load(Ordering::Relaxed) {
                return;
            }
            let Some(mut news) = news else {
                if told.elapsed() > HEARTBEAT / 2 {
                    self.tell("heartbeat", json!({ "cursor": cursor }));
                    told = Instant::now();
                }
                thread::sleep(PAUSE);
                continue;
            };
            cursor = news["cursor"].take();
            let mut event = news["event"].take();
            if event.is_object() {
                event["name"] = self.name.clone();
                event["cursor"] = cursor.clone();
                self.tell("event", event);
            } else {
                self.tell("heartbeat", json!({ "cursor": cursor }));
            }
            told = Instant::now();
        }
    }

    /// Nothing when there is no game, or one that knows no events.
    fn fetch(&self, cursor: &Value, wait: u64) -> Option<Value> {
        let params = json!({ "watch": self.watch, "kinds": self.kinds, "cursor": cursor, "wait": wait });
        let request = json!({ "jsonrpc": "2.0", "id": 1, "method": "events/wait", "params": params });
        let mut answer = crate::ask(&self.here, &request, Some(PATIENCE)).ok()?;
        let result = answer["result"].take();
        result["cursor"].is_string().then_some(result)
    }

    fn tell(&self, what: &str, mut params: Value) {
        params["_meta"] = json!({ SUBSCRIPTION: self.id });
        crate::write(&json!({ "jsonrpc": "2.0", "method": format!("notifications/events/{what}"), "params": params }));
    }
}
