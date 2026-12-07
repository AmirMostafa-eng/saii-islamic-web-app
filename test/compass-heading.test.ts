import { describe, expect, it } from "vitest";
import { absoluteHeading, compassSample, compassTimeout, dialRotation, type CompassState } from "../src/lib/compass-heading";

const listening: CompassState = { status: "listening", heading: null };

describe("absolute compass heading", () => {
  it("reads a heading from an absolute deviceorientation event", () => {
    expect(absoluteHeading({ type: "deviceorientation", absolute: true, alpha: 90 })).toBe(270);
    expect(absoluteHeading({ type: "deviceorientation", absolute: true, alpha: 0 })).toBe(0);
    expect(absoluteHeading({ type: "deviceorientation", absolute: true, alpha: 359.5 })).toBe(0.5);
  });

  it("reads a heading from the deviceorientationabsolute event even without the flag", () => {
    expect(absoluteHeading({ type: "deviceorientationabsolute", alpha: 45 })).toBe(315);
  });

  it("ignores relative events entirely", () => {
    expect(absoluteHeading({ type: "deviceorientation", alpha: 90 })).toBeNull();
    expect(absoluteHeading({ type: "deviceorientation", absolute: false, alpha: 210 })).toBeNull();
  });

  it("uses the iOS webkitCompassHeading, which is already true north", () => {
    expect(absoluteHeading({ type: "deviceorientation", absolute: false, alpha: 10, webkitCompassHeading: 45 })).toBe(45);
    expect(absoluteHeading({ type: "deviceorientation", webkitCompassHeading: 0 })).toBe(0);
    expect(absoluteHeading({ type: "deviceorientation", webkitCompassHeading: 360 })).toBe(0);
  });

  it("treats a negative iOS compass heading as unavailable", () => {
    expect(absoluteHeading({ type: "deviceorientation", webkitCompassHeading: -1 })).toBeNull();
  });

  it("returns nothing when the absolute event carries no alpha", () => {
    expect(absoluteHeading({ type: "deviceorientationabsolute", alpha: null })).toBeNull();
    expect(absoluteHeading({ type: "deviceorientationabsolute" })).toBeNull();
    expect(absoluteHeading({ type: "deviceorientationabsolute", alpha: Number.NaN })).toBeNull();
  });

  it("keeps every heading inside 0..360", () => {
    for (let alpha = 0; alpha < 360; alpha += 7) {
      const heading = absoluteHeading({ type: "deviceorientationabsolute", alpha });
      expect(heading).not.toBeNull();
      expect(heading!).toBeGreaterThanOrEqual(0);
      expect(heading!).toBeLessThan(360);
    }
  });
});

describe("compass state", () => {
  it("never claims a heading while only relative events arrive, then reports the sensor missing", () => {
    let state = listening;
    for (let alpha = 0; alpha < 180; alpha += 3) {
      state = compassSample(state, { type: "deviceorientation", absolute: false, alpha });
      expect(state).toEqual(listening);
    }
    expect(compassTimeout(state)).toEqual({ status: "unavailable", heading: null });
  });

  it("stays unavailable when relative events keep arriving after the timeout", () => {
    let state = compassTimeout(listening);
    state = compassSample(state, { type: "deviceorientation", alpha: 120 });
    expect(state).toEqual({ status: "unavailable", heading: null });
  });

  it("goes live on a synthetic absolute event and follows it", () => {
    let state = compassSample(listening, { type: "deviceorientationabsolute", alpha: 0 });
    expect(state).toEqual({ status: "active", heading: 0 });
    state = compassSample(state, { type: "deviceorientationabsolute", alpha: 90 });
    expect(state).toEqual({ status: "active", heading: 270 });
    state = compassSample(state, { type: "deviceorientation", absolute: true, alpha: 180 });
    expect(state).toEqual({ status: "active", heading: 180 });
  });

  it("recovers from the unavailable state if an absolute event finally arrives", () => {
    const state = compassSample({ status: "unavailable", heading: null }, { type: "deviceorientation", absolute: true, alpha: 30 });
    expect(state).toEqual({ status: "active", heading: 330 });
  });

  it("does not time out once it is live, and ignores samples while idle or manual", () => {
    const active: CompassState = { status: "active", heading: 12 };
    expect(compassTimeout(active)).toEqual(active);
    const manual: CompassState = { status: "manual", heading: null };
    expect(compassSample(manual, { type: "deviceorientationabsolute", alpha: 10 })).toEqual(manual);
  });
});

describe("dial rotation", () => {
  it("turns the arrow to the qibla bearing minus the current heading", () => {
    expect(dialRotation(136, 0)).toBe(136);
    expect(dialRotation(136, 90)).toBe(46);
    expect(dialRotation(136, 300)).toBe(196);
    expect(dialRotation(10, 350)).toBe(20);
    expect(dialRotation(350, 10)).toBe(340);
  });
});
