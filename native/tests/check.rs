//! The type checker, on the scripts and declarations that come with the mod.

use std::path::{Path, PathBuf};
use std::time::Instant;

use psychomode::check;

fn resources() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/main/resources/psychomode")
}

/// A scripts folder as the mod makes it, with the libraries of the tests in dev/tests.
fn folder(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("psychomode-check-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(dir.join("test")).unwrap();
    let dev = resources().join("../../../..");
    let api = std::fs::read_to_string(resources().join("api.d.ts")).unwrap();
    let more = std::fs::read_to_string(dev.join("src/dev/resources/psychomode.d.ts")).unwrap();
    std::fs::write(dir.join("api.d.ts"), api + "\n" + &more).unwrap();
    for (from, to) in [(resources().join("scripts"), dir.clone()), (dev.join("dev/tests/scripts"), dir.join("test"))] {
        for file in scripts(&from) {
            std::fs::copy(&file, to.join(file.file_name().unwrap())).unwrap();
        }
    }
    dir
}

fn scripts(dir: &Path) -> Vec<PathBuf> {
    let files = std::fs::read_dir(dir).unwrap().map(|f| f.unwrap().path());
    files.filter(|f| f.extension().is_some_and(|e| e == "ts")).collect()
}

fn errors(dir: &Path, code: &str, args: &str) -> String {
    check(dir.to_str().unwrap(), "agent.ts", code, args).expect("it was checked")
}

#[test]
fn what_comes_with_the_mod_has_no_errors() {
    let dir = folder("bundled");
    let tests = Path::new(env!("CARGO_MANIFEST_DIR")).join("../dev/tests");
    for file in scripts(&dir).into_iter().chain(scripts(&dir.join("test"))).chain(scripts(&tests)) {
        if file.ends_with("api.d.ts") {
            continue;
        }
        let name = file.strip_prefix(&dir).map_or_else(|_| "agent.ts".into(), |f| f.to_string_lossy().into_owned());
        let found = check(dir.to_str().unwrap(), &name, &std::fs::read_to_string(&file).unwrap(), "");
        assert_eq!(found.as_deref(), Some(""), "{}", file.display());
    }
}

#[test]
fn errors_say_where_and_what() {
    let dir = folder("errors");
    let found = errors(&dir, "const [cow] = world.entities()\nawait player.goTo(cow, { withn: 2 })\non('hurt', (e) => ui.status(e.helth))", "");
    let lines: Vec<&str> = found.lines().collect();
    assert_eq!(lines.len(), 2, "{found}");
    assert!(lines[0].starts_with("2:26 ") && lines[0].ends_with("Did you mean to write 'within'?"), "{found}");
    assert!(lines[1].starts_with("3:31 ") && lines[1].ends_with("Did you mean 'health'?"), "{found}");
    assert!(errors(&dir, "const a = (1", "").starts_with("1:13 "));
}

#[test]
fn imports_are_checked_against_and_stay_in_the_folder() {
    let dir = folder("imports");
    assert!(errors(&dir, "import { gather } from './lib.ts'\nawait gather('*_log', '16')", "").starts_with("2:23 "));
    assert!(errors(&dir, "import { gahter } from './lib.ts'", "").contains("gather"));
    let outside = dir.with_extension("ts");
    std::fs::write(&outside, "export const secret = 1").unwrap();
    let name = outside.file_name().unwrap().to_str().unwrap();
    assert!(errors(&dir, &format!("import {{ secret }} from '../{name}'"), "").contains("Cannot find module"));
}

#[test]
fn options_have_the_types_of_the_script() {
    let dir = folder("args");
    let args = "{ count: number; tool: 'axe' | 'hand' }";
    assert_eq!(errors(&dir, "const n: number = args.count\nn", args), "");
    assert!(errors(&dir, "args.cuont", args).ends_with("Did you mean 'count'?"));
    assert_ne!(errors(&dir, "args.tool === 'sword'", args), "");
    assert_eq!(errors(&dir, "args.anything", ""), "");
}

#[test]
fn what_the_engine_allows_is_no_error() {
    let dir = folder("allowed");
    assert_eq!(errors(&dir, "if (!player.state().dead) return 5\nawait tick()\nreturn 'dead'", ""), "");
    assert_eq!(errors(&dir, "const o: any = JSON.parse('{}')\no.a.b\n// @ts-expect-error\nplayer.nothing", ""), "");
}

/// It may take too long to check, but it is given up then, and the game goes on.
#[test]
fn endless_nesting_does_not_end_the_game() {
    let dir = folder("nesting");
    for (open, close) in [("[", "]"), ("(", ")"), ("-", "")] {
        let code = format!("const x = {}1{}", open.repeat(20_000), close.repeat(20_000));
        let start = Instant::now();
        check(dir.to_str().unwrap(), "agent.ts", &code, "");
        assert!(start.elapsed().as_secs() < 15, "{open}");
    }
    assert_eq!(errors(&dir, "player.pos()", ""), "");
}
/// Not a promise, but to see: `cargo test --release --test check -- --ignored --nocapture`.
#[test]
#[ignore]
fn how_fast_it_is() {
    let dir = folder("speed");
    let code = std::fs::read_to_string(dir.join("schematic.ts")).unwrap();
    for round in 0..6 {
        let mut times: Vec<u128> = (0..50)
            .map(|_| {
                let start = Instant::now();
                assert_eq!(errors(&dir, &code, ""), "");
                start.elapsed().as_micros()
            })
            .collect();
        times.sort_unstable();
        println!("round {round}: median {} us, slowest {} us, memory {} MB", times[25], times[49], memory());
    }
}

fn memory() -> u64 {
    let script = format!("[int]((Get-Process -Id {}).PrivateMemorySize64 / 1MB)", std::process::id());
    let out = std::process::Command::new("powershell").args(["-NoProfile", "-Command", &script]).output();
    out.ok().and_then(|o| String::from_utf8_lossy(&o.stdout).trim().parse().ok()).unwrap_or(0)
}
