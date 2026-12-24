use psychoscript::{HostFunction, HostValue, Runtime};
use std::future::Future;
use std::pin::Pin;
use std::sync::{Arc, Mutex};
use std::task::{Context, Poll};
use std::time::{Duration, Instant};

type Seen = Arc<Mutex<Vec<String>>>;

struct Delay(Instant, bool);

impl Future for Delay {
    type Output = ();
    fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<()> {
        let now = Instant::now();
        if now >= self.0 {
            return Poll::Ready(());
        }
        if !self.1 {
            self.1 = true;
            let (left, waker) = (self.0 - now, cx.waker().clone());
            std::thread::spawn(move || {
                std::thread::sleep(left);
                waker.wake();
            });
        }
        Poll::Pending
    }
}

struct Watch {
    n: f64,
    done: bool,
    seen: Seen,
}

impl Drop for Watch {
    fn drop(&mut self) {
        if !self.done {
            self.seen.lock().unwrap().push(format!("dropped {}", self.n));
        }
    }
}

fn main() {
    let cases = [
        ("fire, then end", r#"ask(1); return "end""#),
        ("fire with then", r#"ask(2).then(() => console.log("then ran")); return "end""#),
        ("async function not awaited", r#"(async () => { await ask(3); console.log("after await") })(); return "end""#),
        ("fire, then await another", r#"ask(4); await ask(5); return "end""#),
        ("two steps not awaited", r#"(async () => { await ask(6); await ask(7) })(); return "end""#),
    ];
    for (name, code) in cases {
        let seen: Seen = Seen::default();
        let kept = seen.clone();
        let runtime = Runtime::make().globals(move |_| {
            let seen = kept.clone();
            let ask = HostFunction::new_async(move |args, _call| {
                let n = match args.first() {
                    Some(HostValue::Number(n)) => *n,
                    _ => 0.0,
                };
                seen.lock().unwrap().push(format!("start {n}"));
                let mut watch = Watch { n, done: false, seen: seen.clone() };
                async move {
                    Delay(Instant::now() + Duration::from_millis(50), false).await;
                    watch.done = true;
                    watch.seen.lock().unwrap().push(format!("done {n}"));
                    Ok(HostValue::Number(n))
                }
            });
            [("ask", ask)]
        });
        let outcome = runtime.execute(code);
        let at = seen.lock().unwrap().len();
        std::thread::sleep(Duration::from_millis(200));
        let seen = seen.lock().unwrap();
        println!("{name}: {outcome:?}");
        println!("  host: {} ({} after the run ended)", seen.join(", "), seen.len() - at);
    }
}