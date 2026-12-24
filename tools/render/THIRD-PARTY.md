# What is in the program besides our own code

For `render.exe`, built as the README says with Blood 0.0.21. **Hand this file out with the program.** Our own code is
MIT like all of Psychomode, see `LICENSE` at the root of the repository.

| Part | Licence | What of it is in the program |
|---|---|---|
| [Blood](https://github.com/anomalyco/blood): runtime, standard library, packages `color`, `image`, `math`, `zip` | MIT | What the program uses of them |
| [Zstandard](https://github.com/facebook/zstd) | BSD, chosen from two | Blood's planner of matches in `std.compress.deflate`, written after it |
| [libdeflate](https://github.com/ebiggers/libdeflate) | MIT | Blood's lazy search of matches in `std.compress.deflate`, written after it |
| [image-rs](https://github.com/image-rs/image) | MIT, chosen from two | The VP8 filters and colours in `image`, which follow it |
| [zmij](https://github.com/vitaut/zmij) | MIT | How `std.text` writes numbers with a point |
| [Dragonbox](https://github.com/jk-jeon/dragonbox) | Apache 2.0 with LLVM exceptions, chosen from two | The same |
| Microsoft's C runtime, `libcmt.lib` and `libvcruntime.lib` | Microsoft's own terms | Start and end of the program, copying of memory |

The list was made from the names of the functions in the linked program (`/MAP` of the linker), compared with Blood's
`THIRD-PARTY-NOTICES.md`. What else is named there is not in the program: no tables of Unicode, FDLIBM, musl or Brotli.
Make it again when the version of Blood or the packages in `package.lock` change.

**Nothing of Mojang's** is in the repository or in the program. Models, textures and letters are read from the player's
own jar while it runs. The sizes of chests, villagers and the like, and what blocks do to light, were read from the
game's classes and written down here as numbers; no code or data file was copied.

## May it be handed out?

All parts but the last: yes, with the texts below. None of them asks for our source or forbids selling.

**Microsoft's runtime is not open source**, and one point is for whoever publishes the program to settle:

- Linking such `.lib` files into programs for others is what they are for, and Microsoft's terms for other libraries
  that come with the tools say so: hand out only the result of linking them. The terms of the Build Tools themselves
  were not read. Microsoft's [list for Visual Studio
  2022](https://learn.microsoft.com/visualstudio/releases/2022/redistribution) names the DLLs and not these two files,
  and no answer of Microsoft's on exactly this was found.
- The Build Tools want a valid licence for Visual Studio of whoever builds with them. The Community edition is free for
  single persons and for open source.
- Without it the program needs `VCRUNTIME140.dll` from Microsoft's
  [redistributable package](https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist), which the player would
  have to install.

This is what was read, not the advice of a lawyer.

## Blood

```
MIT License

Copyright (c) 2026 Anomaly

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## libdeflate, image-rs, zmij

```
libdeflate: Copyright 2016 Eric Biggers
            Copyright 2024 Google LLC
image-rs:   Copyright (c) PistonDevelopers and image-rs contributors
zmij:       Copyright (c) 2025 Victor Zverovich

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Zstandard

```
BSD License

For Zstandard software

Copyright (c) Meta Platforms, Inc. and affiliates. All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

 * Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

 * Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

 * Neither the name Facebook, nor Meta, nor the names of its contributors may
   be used to endorse or promote products derived from this software without
   specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## Dragonbox

Copyright 2020-2025 Junekey Jeon. Under the [Apache License, Version 2.0](https://www.apache.org/licenses/LICENSE-2.0)
with the LLVM exceptions, by which a compiled program doesn't have to bring the text of that licence:

```
As an exception, if, as a result of your compiling your source code, portions
of this Software are embedded into an Object form of such source code, you
may redistribute such embedded portions in such Object form without complying
with the conditions of Sections 4(a), 4(b) and 4(d) of the License.

In addition, if you combine or link compiled forms of this Software with
software that is licensed under the GPLv2 ("Combined Software") and if a
court of competent jurisdiction determines that the patent provision (Section
3), the indemnity provision (Section 9) or other Section of the License
conflicts with the conditions of the GPLv2, you may retroactively and
prospectively choose to deem waived or otherwise exclude such Section(s) of
the License, but only in their entirety and only with respect to the Combined
Software.
```
