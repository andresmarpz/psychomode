//! Rules for the bytes between the game and the engine that hold for any value.

use psychomode::wire;
use psychoscript::HostValue;
use tear_pbt::prelude::*;

/// A value as Java sends it, written by hand here so that `put` is not its own judge.
#[derive(Clone, Debug)]
enum Value {
    Undefined,
    Null,
    Bool(bool),
    Number(f64),
    Text(String),
    List(Vec<Value>),
    Map(Vec<(String, Value)>),
    Bytes(Vec<u8>),
}

fn bytes(v: &Value, out: &mut Vec<u8>) {
    let count = |out: &mut Vec<u8>, tag: u8, n: usize| {
        out.push(tag);
        out.extend((n as u32).to_le_bytes());
    };
    match v {
        Value::Undefined => out.push(0),
        Value::Null => out.push(1),
        Value::Bool(b) => out.push(if *b { 3 } else { 2 }),
        Value::Number(n) => {
            out.push(4);
            out.extend(n.to_le_bytes());
        }
        Value::Text(s) => {
            count(out, 5, s.len());
            out.extend(s.as_bytes());
        }
        Value::List(items) => {
            count(out, 6, items.len());
            items.iter().for_each(|i| bytes(i, out));
        }
        Value::Map(fields) => {
            count(out, 7, fields.len());
            for (k, i) in fields {
                out.extend((k.len() as u32).to_le_bytes());
                out.extend(k.as_bytes());
                bytes(i, out);
            }
        }
        Value::Bytes(b) => {
            count(out, 8, b.len());
            out.extend(b);
        }
    }
}

/// Builds a value from a tape of small numbers, which shrinks to a short one.
fn value(tape: &mut impl Iterator<Item = u8>, depth: usize) -> Value {
    let mut next = || tape.next().unwrap_or(0);
    let kind = next() % if depth == 0 { 6 } else { 8 };
    let n = (next() % 4) as usize;
    const TEXTS: [&str; 5] = ["", "a", "né", "\u{1F600}", "$java"];
    match kind {
        0 => Value::Null,
        1 => Value::Undefined,
        2 => Value::Bool(n > 1),
        3 => Value::Number([0.0, -1.5, f64::MAX, f64::NAN][n]),
        4 => Value::Text(TEXTS[(next() % 5) as usize].into()),
        5 => Value::Bytes((0..n).map(|_| next()).collect()),
        6 => Value::List((0..n).map(|_| value(tape, depth - 1)).collect()),
        // Two fields of one name are one, so each has its own.
        _ => Value::Map((0..n).map(|i| (format!("{}{i}", TEXTS[i]), value(tape, depth - 1))).collect()),
    }
}

#[tear_pbt::test(runs = 1000)]
fn any_value_comes_back_as_it_was() {
    property(gens::vec(gens::i32_range(0..=255), 0..=60), |cx, tape| {
        let v = value(&mut tape.iter().map(|n| *n as u8), 4);
        cx.collect(match v {
            Value::List(_) | Value::Map(_) => "nested",
            _ => "single",
        });
        let mut sent = Vec::new();
        bytes(&v, &mut sent);
        let Ok(read) = wire::read(&sent) else { panic!("{v:?} was refused") };
        let mut back = Vec::new();
        wire::put(&mut back, &read);
        assert_eq!(sent, back, "{v:?}");
    })
    .check();
}

#[tear_pbt::test(runs = 3000)]
fn no_bytes_crash_the_engine() {
    // Mostly tags and small lengths, as those lead the furthest in.
    property(gens::vec(gens::i32_range(0..=12), 0..=40), |_cx, tape| {
        let sent: Vec<u8> = tape.iter().map(|n| if *n == 12 { 255 } else { *n as u8 }).collect();
        let _ = wire::read(&sent);
    })
    .check();
}

/// Lists in lists, far deeper than any stack holds: an error, and not the end of the game.
#[test]
fn endless_nesting_is_an_error() {
    let deep: Vec<u8> = [6, 1, 0, 0, 0].repeat(1_000_000);
    assert!(wire::read(&deep).is_err());
    let mut v = HostValue::Null;
    for _ in 0..200 {
        v = HostValue::array([v]);
    }
    let mut out = Vec::new();
    wire::put(&mut out, &v);
    assert!(wire::read(&out).is_ok());
}
