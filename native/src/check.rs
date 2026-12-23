//! Finds type errors in a script before it runs, with the TypeScript compiler that is a part of this library.
//!
//! It sees the scripts folder and nothing else: `api.d.ts` for the game's functions, and what the script imports. Only
//! errors in the script itself are told, as one in a library is not for its user to mend.

use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::Path;
use std::sync::Arc;
use std::sync::mpsc::channel;
use std::time::{Duration, SystemTime};

use tsrs_compiler::diagnosticwriter::write_flattened_diagnostic_message;
use tsrs_compiler::{Context, ProgramOptions, free_unshared_program, new_compiler_host, new_program};
use tsrs_core::arena::Region;
use tsrs_core::{
    CompilerOptions, ModuleDetectionKind, ModuleKind, ModuleResolutionKind, P, ScriptTarget, Tristate, tspath,
};
use tsrs_vfs::{Entries, FS, FileInfo, bundled};

/// The checker recurses deeply. This is only address space until it is used.
const STACK: usize = 256 << 20;

/// `return` at the top level, which scripts may use and modules may not.
const RETURN_OUTSIDE_A_FUNCTION: i32 = 1108;

/// Most take some hundredths of a second, but there is no end to what can be written.
const LONGEST: Duration = Duration::from_secs(10);

/// More errors than this say nothing new.
const MOST: usize = 20;

/// What `api.d.ts` says about `args`, which is put in place for each script.
const ARGS: &str = "declare const args: Record<string, any>";

/// The errors of a script, one after another as `line:column message`; empty when there are none, and `None` when it
/// could not be checked. `args` is the type of its options, or empty when they are not known.
pub fn check(dir: &str, name: &str, code: &str, args: &str) -> Option<String> {
    let [dir, name, code, args] = [dir, name, code, args].map(String::from);
    let (tell, told) = channel();
    let work = move || {
        let found = catch_unwind(AssertUnwindSafe(|| errors(&dir, &name, &code, &args)));
        // Nobody listens any more when it took too long.
        let _ = tell.send(found.ok().flatten());
    };
    std::thread::Builder::new().name("Psychomode checker".into()).stack_size(STACK).spawn(work).ok()?;
    told.recv_timeout(LONGEST).ok()?
}
fn errors(dir: &str, name: &str, code: &str, args: &str) -> Option<String> {
    let root = tspath::normalize_path(dir);
    let script = tspath::normalize_path(&format!("{root}/{name}"));
    let api = format!("{root}/api.d.ts");
    let mut declarations = std::fs::read_to_string(&api).ok()?;
    if !args.is_empty() {
        declarations = declarations.replace(ARGS, &format!("declare const args: {args}"));
    }
    let folder = Folder { root: format!("{root}/"), given: [(script.clone(), code.into()), (api.clone(), declarations)] };
    // All that is made for this check is in here, and goes with it.
    let region = Region::new(1 << 20);
    let _scope = region.enter();
    let options = CompilerOptions {
        target: ScriptTarget::ES_NEXT,
        module: ModuleKind::ES_NEXT,
        module_resolution: ModuleResolutionKind::BUNDLER,
        module_detection: ModuleDetectionKind::Force,
        lib: Some(vec!["lib.esnext.d.ts".into()]),
        types: Some(Vec::new()),
        allow_importing_ts_extensions: Tristate::True,
        no_emit: Tristate::True,
        skip_lib_check: Tristate::True,
        strict: Tristate::True,
        no_implicit_any: Tristate::False,
        use_unknown_in_catch_variables: Tristate::False,
        ..CompilerOptions::default()
    };
    let paths = tspath::ComparePathsOptions {
        use_case_sensitive_file_names: folder.use_case_sensitive_file_names(),
        current_directory: root.clone(),
    };
    let host = new_compiler_host(&root, Arc::new(bundled::wrap_fs(folder)), &bundled::lib_path(), None, None, None);
    let config = tsrs_tsoptions::new_parsed_command_line(P::new(options), vec![script.clone(), api], Vec::new(), paths);
    let mut program = ProgramOptions::new(P::new(config), host);
    // What other threads make would not be in the region.
    program.single_threaded = Tristate::True;
    let context = Context::default();
    let program = new_program(&context, program).ok()?;
    let text = program.get_source_file(&script).map(|file| {
        let mut found = program.get_syntactic_diagnostics(&context, Some(file));
        if found.iter().all(|d| d.code() == RETURN_OUTSIDE_A_FUNCTION) {
            found = program.get_semantic_diagnostics(&context, Some(file));
        }
        found.retain(|d| d.code() != RETURN_OUTSIDE_A_FUNCTION);
        let mut lines: Vec<String> = found
            .iter()
            .take(MOST)
            .map(|&d| {
                let at = d.pos().unwrap_or(0).min(code.len() as u32);
                let (line, column) = tsrs_scanner::get_ecma_line_and_utf16_character_of_position(&*file, at);
                let mut message = Vec::new();
                write_flattened_diagnostic_message(&mut message, d, "\n");
                format!("{}:{} {}", line + 1, i64::from(column) + 1, String::from_utf8_lossy(&message))
            })
            .collect();
        if found.len() > MOST {
            lines.push(format!("and {} more", found.len() - MOST));
        }
        lines.join("\n")
    });
    // SAFETY: only text is left of it.
    unsafe { free_unshared_program(program) };
    text
}

/// The scripts folder, with two files as they are given here rather than on the disk.
struct Folder {
    root: String,
    given: [(String, String); 2],
}

impl Folder {
    fn same(&self, a: &str, b: &str) -> bool {
        if self.use_case_sensitive_file_names() { a == b } else { a.eq_ignore_ascii_case(b) }
    }
    fn given(&self, path: &str) -> Option<&String> {
        self.given.iter().find(|(p, _)| self.same(p, path)).map(|(_, text)| text)
    }
    /// The path, if it is in the folder.
    fn inside<'a>(&self, path: &'a str) -> Option<&'a Path> {
        let start = path.get(..self.root.len())?;
        (self.same(start, &self.root) && !path.contains("/../")).then(|| Path::new(path))
    }
}

const READ_ONLY: &str = "the checker writes nothing";

impl FS for Folder {
    fn use_case_sensitive_file_names(&self) -> bool {
        cfg!(target_os = "linux")
    }
    fn file_exists(&self, path: &str) -> bool {
        self.given(path).is_some() || self.inside(path).is_some_and(Path::is_file)
    }
    fn read_file(&self, path: &str) -> Option<String> {
        self.given(path).cloned().or_else(|| std::fs::read_to_string(self.inside(path)?).ok())
    }
    fn directory_exists(&self, path: &str) -> bool {
        self.same(&format!("{path}/"), &self.root) || self.inside(path).is_some_and(Path::is_dir)
    }
    fn get_accessible_entries(&self, _: &str) -> Entries {
        Entries::default()
    }
    fn stat(&self, _: &str) -> Option<FileInfo> {
        None
    }
    fn realpath(&self, path: &str) -> String {
        path.into()
    }
    fn write_file(&self, _: &str, _: &str) -> Result<(), String> {
        Err(READ_ONLY.into())
    }
    fn append_file(&self, _: &str, _: &str) -> Result<(), String> {
        Err(READ_ONLY.into())
    }
    fn remove(&self, _: &str) -> Result<(), String> {
        Err(READ_ONLY.into())
    }
    fn chtimes(&self, _: &str, _: SystemTime, _: SystemTime) -> Result<(), String> {
        Err(READ_ONLY.into())
    }
}
