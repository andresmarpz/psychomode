//! Values between the engine and the game, as compact little-endian bytes.
//!
//! `tag` then: 4 number `f64`; 5 string `u32 len, utf8`; 6 array `u32 n, values`; 7 object `u32 n, (u32 len, utf8,
//! value)*`; 8 bytes `u32 len, bytes`; 9 `Int32Array` `u32 n, i32*`; 10 error `string name, string message`.
//! 0 undefined, 1 null, 2 false and 3 true have no body.

use psychoscript::{Data, HostError, HostResult, HostString, HostValue, TypedArray, TypedKind};

pub fn put_str(out: &mut Vec<u8>, s: &str) {
    out.extend_from_slice(&(s.len() as u32).to_le_bytes());
    out.extend_from_slice(s.as_bytes());
}

fn put_text(out: &mut Vec<u8>, s: &HostString) {
    put_str(out, &s.to_string_lossy());
}

fn put_count(out: &mut Vec<u8>, tag: u8, n: usize) {
    out.push(tag);
    out.extend_from_slice(&(n as u32).to_le_bytes());
}

pub fn put(out: &mut Vec<u8>, v: &HostValue) {
    match v {
        HostValue::Undefined => out.push(0),
        HostValue::Null => out.push(1),
        HostValue::Bool(b) => out.push(2 + *b as u8),
        HostValue::Number(n) | HostValue::Date(n) => {
            out.push(4);
            out.extend_from_slice(&n.to_le_bytes());
        }
        HostValue::String(s) => {
            out.push(5);
            put_text(out, s);
        }
        HostValue::Array(items) => {
            put_count(out, 6, items.len());
            for item in items {
                match item {
                    Some(v) => put(out, v),
                    None => out.push(0),
                }
            }
        }
        HostValue::Set(items) => {
            put_count(out, 6, items.len());
            items.iter().for_each(|v| put(out, v));
        }
        HostValue::Object(fields) => {
            put_count(out, 7, fields.len());
            for (k, v) in fields {
                put_text(out, k);
                put(out, v);
            }
        }
        HostValue::Bytes(b) | HostValue::Buffer(b) => {
            put_count(out, 8, b.len());
            out.extend_from_slice(b);
        }
        HostValue::TypedArray(t) => {
            let values = t.values();
            put_count(out, 6, values.len());
            for n in values {
                put(out, &HostValue::Number(n));
            }
        }
        HostValue::Error(e) | HostValue::Located(e) => {
            out.push(10);
            put_text(out, &e.name);
            put_text(out, &e.message);
        }
        other => match other.to_json() {
            Some(json) => put(out, &HostValue::from_json(&json)),
            None => out.push(0),
        },
    }
}

pub fn put_data(out: &mut Vec<u8>, v: &Data) {
    match v {
        Data::Null | Data::FunctionMarker => out.push(1),
        Data::Bool(b) => out.push(2 + *b as u8),
        Data::Number(n) => {
            out.push(4);
            out.extend_from_slice(&n.as_f64().unwrap_or(f64::NAN).to_le_bytes());
        }
        Data::String(s) => {
            out.push(5);
            put_text(out, s);
        }
        Data::Array(items) => {
            put_count(out, 6, items.len());
            items.iter().for_each(|v| put_data(out, v));
        }
        Data::Object(fields) => {
            put_count(out, 7, fields.len());
            for (k, v) in fields {
                put_text(out, k);
                put_data(out, v);
            }
        }
    }
}

/// As deep as lists and objects may be in one another; more would run out of stack, and end the game.
const DEEPEST: usize = 256;

struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        let (head, rest) = self.0.split_at_checked(n)?;
        self.0 = rest;
        Some(head)
    }
    fn count(&mut self) -> Option<usize> {
        Some(u32::from_le_bytes(self.take(4)?.try_into().ok()?) as usize)
    }
    fn text(&mut self) -> Option<String> {
        let n = self.count()?;
        Some(String::from_utf8_lossy(self.take(n)?).into_owned())
    }
    fn value(&mut self, depth: usize) -> Option<HostResult> {
        if depth > DEEPEST {
            return None;
        }
        Some(Ok(match self.take(1)?[0] {
            0 => HostValue::Undefined,
            1 => HostValue::Null,
            2 => HostValue::Bool(false),
            3 => HostValue::Bool(true),
            4 => HostValue::Number(f64::from_le_bytes(self.take(8)?.try_into().ok()?)),
            5 => HostValue::String(self.text()?.into()),
            6 => {
                let n = self.count()?;
                let mut items = Vec::with_capacity(n.min(self.0.len()));
                for _ in 0..n {
                    items.push(Some(self.value(depth + 1)?.ok()?));
                }
                HostValue::Array(items)
            }
            7 => {
                let n = self.count()?;
                let mut fields = Vec::with_capacity(n.min(self.0.len()));
                for _ in 0..n {
                    let key = self.text()?;
                    fields.push((key.into(), self.value(depth + 1)?.ok()?));
                }
                HostValue::Object(fields)
            }
            8 => {
                let n = self.count()?;
                HostValue::Bytes(self.take(n)?.to_vec())
            }
            9 => {
                let n = self.count()?;
                HostValue::TypedArray(TypedArray::new(
                    TypedKind::I32,
                    self.take(n.checked_mul(4)?)?.to_vec(),
                )?)
            }
            10 => {
                let name = self.text()?;
                let message = self.text()?;
                // Only standard names make a class; as a field, any name reaches the script.
                let error = HostError::named(name.as_str(), message)
                    .with_field("name", HostValue::String(name.into()));
                return Some(Err(HostValue::Located(Box::new(error))));
            }
            _ => return None,
        }))
    }
}

/// A value the game sent, or what it throws.
pub fn read(bytes: &[u8]) -> HostResult {
    Reader(bytes)
        .value(0)
        .unwrap_or_else(|| Err(HostError::located("Error", "the game sent a malformed value")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn values_round_trip() {
        let v = HostValue::object([
            ("n", HostValue::Number(-1.5)),
            ("s", HostValue::String("né✓".into())),
            ("a", HostValue::array([HostValue::Null, HostValue::Bool(true), HostValue::Undefined])),
            ("b", HostValue::Bytes(vec![1, 2, 3])),
        ]);
        let mut out = Vec::new();
        put(&mut out, &v);
        let mut again = Vec::new();
        put(&mut again, &read(&out).ok().unwrap());
        assert_eq!(out, again);
    }

    #[test]
    fn malformed_bytes_are_an_error_not_a_panic() {
        for bytes in [&[][..], &[5, 255, 255, 255, 255], &[6, 9, 0, 0, 0, 1], &[99]] {
            assert!(read(bytes).is_err());
        }
    }
}
