# Tasmee3 real-take recordings

Place files as `test/takes/<name>.wav` and metadata as `<name>.json`:

```json
{"page":1,"startAyah":1,"expect":{"outcome":"complete"}}
```

Required recording checklist:

1. Correct recitation, 3–4 ayahs, normal pace
2. Correct recitation, fast pace
3. Wrong word with a similar-sounding substitute
4. Skipped word
5. Skipped ayah
6. Swapped adjacent words
7. Extra inserted word
8. Harakat-only error; must not stop
9. 3–4 s hesitation followed by correct continuation; must not stop
10. Background noise with correct recitation
11. Restart at an earlier ayah for back-follow
12. Multiple voices and devices where possible

No human take files are present yet. `npm run test:takes` reports only takes that exist.
