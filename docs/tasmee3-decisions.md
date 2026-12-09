# Tasmee3 decisions

- Branch: `tasmee3`, based on `main`.
- The implementation reuses the existing QCF v2 page API, page font loader, RTL manuscript layout, and Quran cache conventions.
- Ambiguities are resolved conservatively: uncertainty never reveals or stops.
- The desktop sidebar exposes «التسميع»; the mobile bottom bar remains at five entries.
- Storage key: `sakina:v1:tasmee3:lastPage`.
- The browser pipeline is local-only. No audio or hypothesis is sent to a server.
- The model repository is initially requested as `tarteel-ai/whisper-base-ar-quran`; the exact export is owned by the project owner and will be pinned in deployment.
- Community exports remain untrusted and are not the default.
- A real ASR result is considered a confirmed mismatch only after repeated candidate hypotheses and re-decoding agree.
- Missing per-word API text is resolved from `public/data/quran-uthmani.json`; mismatches are logged rather than silently changing the Mushaf.
- Human real-take files and a selftest wav remain external inputs not present in this checkout.
