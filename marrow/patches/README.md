# Patches on Marrow

Applied by `node dev/game.mjs marrow build` to the commit in `../UPSTREAM`, in the order of their names.

**Development only.** `0001-fused-mods-provide-extern-services.patch` lets a fused mod call native code, so that test
games can run the Rust engine (`../packages/pm_engine`) until `pm_script`, pure Blood, takes over. Marrow refused the
feature (their issue 212): it is never released, never sent to them, and removed when `pm_script` runs scripts. Nothing
that we release may need it.
