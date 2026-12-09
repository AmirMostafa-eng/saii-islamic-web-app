import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Tasmee3 real takes", () => {
  it("reports the available take suite honestly", () => {
    const folder = path.resolve(process.cwd(), "test/takes");
    const wavs = fs.existsSync(folder)
      ? fs.readdirSync(folder).filter((name) => name.endsWith(".wav"))
      : [];
    for (const wav of wavs) {
      const json = path.join(folder, wav.replace(/\.wav$/, ".json"));
      if (!fs.existsSync(json)) throw new Error(`Missing take metadata: ${json}`);
    }
    if (wavs.length === 0) {
      console.info("tasmee3 real takes: no recordings present; human take cases remain untested");
    }
    expect(wavs.every((wav) => fs.existsSync(path.join(folder, wav.replace(/\.wav$/, ".json"))))).toBe(true);
  });
});
