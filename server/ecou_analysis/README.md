# Ecou Analysis Engine — Emilia

The Node service invokes this private Python module through its CLI after receiving the two Ecou drawings. The prototype calculates movement metrics and needs a validated reference before it can confirm a human session.

## Run (from repository root, WSL/Linux)

Activate your existing venv or create one outside the repo. Install dependencies:

```bash
python -m pip install -r server/ecou_analysis/requirements.txt
python -m pytest server/ecou_analysis/tests -v
python -m server.ecou_analysis.demo
python -m server.ecou_analysis.demo --json --shape heart --kind noisy | python -m server.ecou_analysis
```

The CLI reads one JSON session from stdin and writes one JSON result to stdout. Exit code 2 indicates invalid data. From Python: `from server.ecou_analysis import analyze; result = analyze(session)`.

## Interface contract

The Node server passes `{ "challenge": { "shape": "circle" }, "device": "mouse", "attempts": [{"points": [[x,y,t_ms], ...]}, ...] }`. The live page sends two attempts. Existing records may contain three. Each attempt has 8–5000 points, expressed in local CSS pixels with nondecreasing timestamps relative to pointer down. The frontend captures `reactionTime` in milliseconds. The engine calculates duration from the point timestamps. The star template describes a five-point outline with 10 alternating vertices. Legacy eight and spiral records receive generic geometry metrics.

The live page sends objects such as `{ "x":100, "y":200, "t":0, "pressure":0.4, "type":"pointermove" }` and sets `pointerType` on each attempt. Use one point format per attempt. Mouse and trackpad can both report `mouse`. The engine ignores default mouse pressure and can analyze varying pen or touch pressure when available. Node stores the raw traces and analysis in `data/ecou/` and keeps the score and detailed metrics out of the public response.

## What the output means

`metrics.pair`: common-scale distance, variance, error growth, alignment, scale/rotation, closure and exact-copy indication. `metrics.geometry`: template distance, circularity, radial variation, approximate mirror symmetry. `metrics.motion`: size-normalized speed, curvature, acceleration, jerk and speed peaks; uniform time interpolation and smoothing. `metrics.timing`: event interval variability, duration, optional reaction time, event gaps (not proof of physical pauses). `metrics.pressure`: optional pressure variation and correlations. `metrics.cross`: approximate speed-error and inter-attempt speed-profile correlations. Third trace optionally reports pair distances. Missing signals are null, not zero. Shape-reference metrics are descriptive and not used to punish poor drawing. Tremor spectrum, replay detection, device attestation, and adaptive adversarial evaluation are not implemented.

Without a trusted reference the verdict is `unclear` and score `null`, even for synthetic copies. Demo fixtures are not real human data and cannot establish accuracy. A reference score is the fraction of available selected metrics within descriptive human bands, not a probability. Out-of-band traces and exact copies remain `unclear`; no `bot` verdict is enabled in this conservative prototype. Do not send internal metrics, calibration bands or thresholds back to a public client; return the verdict only (and the backend's token if applicable). Keep analysis code, reference and participant data private; the repository archive only proves current static mounts, not deployment security.

## Raw comparison (version 2)

The primary pair score uses 128 equally spaced arc-length samples in the original canvas coordinate system. No independent translation, rotation, scaling or closure is applied. `metrics.spatial.memory` reports raw RMSE in CSS pixels and `100/(1+RMSE/R1)`, where R1 is the RMS radius of the first drawing, shared by both traces. This is a geometric similarity index, not a human probability. Start-relative RMSE, Procrustes, and DTW remain diagnostics. `pair.roughness` uses raw error vectors; `aligned_roughness` is auxiliary. With large acquisition gaps the engine abstains from the primary comparison. Rebuild any version-1 calibration reference and validate again before use; version 1 is ignored.

## Calibration (offline)

Collect consented samples, assign anonymous `participantId` per person, label sessions in a trusted collection process, and keep the raw sessions local. A JSON array of sessions with `kind: "human"`, `participantId`, `challenge.shape`, `device` and `attempts` is accepted. Keep separate people for validation and final testing. Build per-shape/device bands (at least 20 distinct participants **per group**, participant-weighted medians, 5th–95th percentiles):

```bash
python -m server.ecou_analysis.calibrate /path/to/consented_humans.json server/ecou_analysis/reference.json
python -m server.ecou_analysis --reference server/ecou_analysis/reference.json < /path/to/heldout_session.json
```

`human_threshold` remains null until the team validates and selects a cutoff on independent human and bot sessions. With bands but no cutoff, the engine still returns `unclear` along with an internal score. Do not treat outliers as bots. Need alternative verification for users with motor difficulties. Score comparability depends on available metrics and device group; check validation by group and report false acceptance/rejection. The reference builder is not a classifier training/evaluation pipeline. Delete participant data after the agreed retention period.
