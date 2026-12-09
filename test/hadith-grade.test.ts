import { describe, expect, it } from "vitest";
import { displayGrade, gradeKind, isStrong } from "../src/lib/hadith-grade.mjs";

describe("hadith grades", () => {
  it("sees through diacritics, kashida and Urdu letters", () => {
    for (const grade of ["صَحِيح", "صَحِيحٌ", "صـحـيـح", "صحیح", "حـسـن", "حَسَنٌ", "إسنادہ حسن"]) expect(isStrong(grade)).toBe(true);
    expect(gradeKind("ضَعِيف")).toBe("daif");
    expect(gradeKind("ضـعـيـف")).toBe("daif");
  });
  it("treats agreed-upon as strong", () => {
    expect(gradeKind("مُتَّفَقٌ عَلَيْهِ")).toBe("sahih");
    expect(isStrong("متفق عليه")).toBe(true);
  });
  it("fails a grade that names a weak part, even with harakat", () => {
    expect(isStrong("حسن, ضَعِيف")).toBe(false);
    expect(isStrong("لا أصل له بهذا اللفظ، وانظر الحديس ١٩٢، حسن")).toBe(false);
    expect(isStrong("ضعيف إلا الشطر الأول فصحيح")).toBe(false);
  });
  it("shows an unstudied hadith as ungraded and never as strong", () => {
    expect(gradeKind("لم تتمّ دراسته")).toBe("none");
    expect(gradeKind("لم تتمّ دراسته, لم تتمّ دراسته")).toBe("none");
    expect(isStrong("لم تتمّ دراسته, حسن")).toBe(false);
    expect(gradeKind(null)).toBe("none");
  });
  it("leaves partial and conditional sahih grades as strong for now", () => {
    expect(isStrong("صحيح دون قوله ثلاث مرات")).toBe(true);
    expect(isStrong("حسن لكن بلفظ أربع ركعات")).toBe(true);
  });
  it("cleans kashida for display but keeps the harakat", () => {
    expect(displayGrade("صـحـيـح")).toBe("صحيح");
    expect(displayGrade("صَحِيحٌ")).toBe("صَحِيحٌ");
  });
});
