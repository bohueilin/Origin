# Optional Mac lane: local SGLang on Apple silicon

**Prepared only.** The offline plan was checked. No SGLang installation, model download, server launch or local inference run was performed.

This recipe needs the owner's approval before each of these steps:

- the source download;
- the dependency install;
- the model download.

It targets one Apple silicon Mac with enough unified memory for the pinned model and a 32k context. How much that takes has not been measured (question 8 below). The lane is deliberately narrow:

- loopback only, text only, one model;
- no tools, no media fetching, no public router and no admin operations.

## Pinned versions (read 2026-12-08; server flags re-read 2026-12-10)

| Item | Pin | Note |
|---|---|---|
| SGLang | tag `v1.0.0`, commit `168f85b3a1d85935da845cef2dd7fdd777329db1` | Tag created 2026-12-01; GitHub release published 2026-12-04. PyPI has Linux wheels only, so a Mac install is from source. |
| Python | 3.12 | The Apple guide uses 3.12. Upstream CI uses 3.11. |
| Apple extra | `python[all_mps]` | Pins `torch==2.13.0`. Asks for `mlx>=0.32.4` and `mlx-lm` as floors only, so the lock file below pins them. |
| Model (first choice) | `Qwen/Qwen3-4B-Instruct-2507` @ `cdbee75f17c01a7cc42f958dc650907174af0554` | 8.04 GB, Apache-2.0. |
| Model (alternative) | `mlx-community/Qwen2.5-7B-Instruct-4bit` @ `c26a38f6a37d0a51b4e9a1eb3026530fa35d9fed` | 4.28 GB. |
| Model (alternative) | `Qwen/Qwen2.5-7B-Instruct` @ `a09a35458c702b33eeacc393d103063234e8bc28` | 15.23 GB. |

None of these models is documented as tested with SGLang on a Mac.

The model revision is pinned at download time (`hf download --revision`, step 3), and the server then loads that local directory. The server is never given a revision, so it cannot resolve a different one.

Sources:

- https://docs.sglang.io/docs/hardware-platforms/apple_metal.md
- https://docs.sglang.io/docs/advanced_features/server_arguments.md
- https://github.com/sgl-project/sglang/releases/tag/v1.0.0

## Recipe (each block waits for approval)

1. Source at the pinned commit. This step is a download.

   ```bash
   git clone --filter=blob:none https://github.com/sgl-project/sglang.git "$HOME/src/sglang"
   cd "$HOME/src/sglang"
   git checkout --detach 168f85b3a1d85935da845cef2dd7fdd777329db1
   ```

   Confirm the two output lines both match the pinned commit.

   ```bash
   git rev-parse 'v1.0.0^{commit}' HEAD
   ```

2. Environment and a reviewed lock. The install itself is a separate approval.

   Create the environment and swap in the non-CUDA project file:

   ```bash
   uv venv --python 3.12 .venv
   . .venv/bin/activate
   cp python/pyproject_other.toml python/pyproject.toml
   ```

   Then write the full dependency lock for review:

   ```bash
   uv pip compile python/pyproject.toml --extra all_mps -o "$HOME/src/sglang-mac.lock.txt"
   ```

   After the lock is reviewed, install from it:

   ```bash
   uv pip install -r "$HOME/src/sglang-mac.lock.txt"
   uv pip install --no-deps -e python
   ```

   Record the installed versions:

   ```bash
   python -c "import sglang, torch, mlx.core as mx; print(sglang.__version__, torch.__version__, mx.__version__)"
   ```

3. Model at a pinned revision, saved to a local directory. This step is a download.

   ```bash
   hf download Qwen/Qwen3-4B-Instruct-2507 --revision cdbee75f17c01a7cc42f958dc650907174af0554 --local-dir "$HOME/models/qwen3-4b-instruct-2507"
   ```

4. Launch on loopback, offline, from that local directory, with the MLX backend and MLX sampling. Run the server in the background and use the same shell for the remaining steps so the client inherits the temporary inference key. Keep it out of logs and shared artifacts.

   ```bash
   SGLANG_API_KEY="$(openssl rand -hex 24)"
   export SGLANG_API_KEY
   SGLANG_USE_MLX=1 SGLANG_USE_PICKLE_IPC=false HF_HUB_OFFLINE=1 \
     python -m sglang.launch_server \
       --model-path "$HOME/models/qwen3-4b-instruct-2507" \
       --served-model-name qwen3-4b-instruct-2507 \
       --host 127.0.0.1 --port 30000 --api-key "${SGLANG_API_KEY:?Key generation failed}" \
       --context-length 32768 --grammar-backend xgrammar \
       --mlx-enable-sampling \
       --disable-decode-cuda-graph --disable-prefill-cuda-graph &
   ```

   - `--mlx-enable-sampling` is required here. Without it, the documented MLX path decodes by greedy argmax, and the grammar vocab masks that structured output needs are applied only with this flag. The docs also say penalties are not applied.
   - The two `--disable-*-cuda-graph` flags are in the Apple guide's launch command.

   - The Apple guide's example binds `0.0.0.0`. This recipe uses `127.0.0.1` on purpose.
   - Pass no `--admin-api-key`. The harness never calls admin endpoints.
   - Confirm the environment variable names above in the pinned source before use. They are taken from the docs and advisories, not from a run.

5. Wait for the server to finish starting. Before sending anything, confirm that this server listens on `127.0.0.1:30000` and that every other listener it opened is also on loopback. Stop if the server is missing, the address differs or you cannot identify its listeners.

   ```bash
   lsof -nP -iTCP -sTCP:LISTEN | grep -i python
   ```

6. Return to the Origin repository root in the same shell. Create a fresh run directory outside the checkout and plan the local pilot. This step sends no requests.

   ```bash
   OUT=$(mktemp -d "$HOME/sglang-pilot.XXXXXXXX")
   node tools/inference-lab/run.mjs plan --config tools/inference-lab/config.example.json \
     --pilot sglang-mac --out "${OUT:?Create an output directory first}/sglang.manifest.json"
   ```

   - The `sglang-mac` pilot has a zero ceiling and zero rates: local compute is not metered.
   - The adapter refuses any endpoint that is not `http://127.0.0.1:<port>/v1/chat/completions` (or the `[::1]` form).
   - The example profile permits `temperature`, `max_tokens` and `top_p`. The pilot requests only the first two.

7. Stop for the owner's approval of this manifest and its digest. Only after approval, set `APPROVED_SHA256` to the independently recorded digest. The next command sends real requests to the local server and claims the approval once.

   ```bash
   node tools/inference-lab/run.mjs live \
     --manifest "${OUT:?Use the directory from step 6}/sglang.manifest.json" \
     --approved-sha256 "${APPROVED_SHA256:?Obtain approval for this manifest first}" \
     --out "$OUT/sglang-run" --approve-spend-usd 0 --attest
   ```

   Preserve the output directory. Record the bundle digest and signer alongside the approved manifest digest in a separately controlled record. Follow the [offline verification procedure](README.md#experiment-protocol) even if the runner stopped early.

## Security notes

- CERT/CC has published several vulnerability notes for SGLang: VU#665416, VU#915947, VU#777338, VU#326070 and VU#281278. Several list no fix.
- Keep the server on loopback and the pickle IPC off.
- Stop the server when the run ends or if you abandon the pilot. Confirm its listeners are gone and run `unset SGLANG_API_KEY` in the client shell.
- Never expose the port through a tunnel or a router.

## Capability questions to answer on first run

Record each answer, with the evidence for it, before a result from this lane is compared with anything.

1. **Structured output.** With `--mlx-enable-sampling`, does `response_format` `json_schema` constrain generation on the MLX backend with `xgrammar`? Does the server accept `strict: true`, or reject or ignore it?
2. **Usage.** Does the response carry `usage` with `prompt_tokens` and `completion_tokens`? The harness requires both. If the server returns `total_tokens`, it must equal their sum.
3. **`max_tokens`.** Does it stop generation exactly, with `finish_reason: "length"`?
4. **Repeatability.** Is `temperature: 0` greedy on MLX, and are repeats identical on this machine?
   - That would be MLX-only repeatability, never cross-runtime determinism.
   - Seeding is documented but untested here. The server-arguments page describes a per-request `sampling_seed` under `--enable-deterministic-inference`, "deterministic within MLX only". The harness requests no seed.
5. **Ports.** Which ports does the server open besides 30000 (IPC, metrics)? Are they all loopback?
6. **Authentication.** Does `--api-key` guard `/v1/chat/completions`? Which endpoints answer without it?
7. **Network at start.** With `HF_HUB_OFFLINE=1` set, does the server make any outbound connection at start?
8. **Memory.** How much memory does the model take with a 32k context, measured with Activity Monitor or `vm_stat`, while the rest of the machine stays usable?
9. **Chat template.** Is the applied chat template the tokenizer's own? Record the rendered prompt for one task.
10. **Adapters.** Native MLX LoRA support is unverified for this pin; the Apple guide does not mention it. Exported Fireworks PEFT adapters are not assumed to load. Any adapter test is a separate, approved experiment.
