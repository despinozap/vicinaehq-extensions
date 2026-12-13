import { describe, expect, it } from "vitest";
import { ceilToHalfHour, postponeDueAt, postponeOptions } from "./postpone";

function local(hours: number, minutes: number, day = 14): Date {
  return new Date(2026, 7, day, hours, minutes);
}

describe("ceilToHalfHour", () => {
  it("rounds up to the next half hour", () => {
    expect(ceilToHalfHour(local(14, 2))).toEqual(local(14, 30));
    expect(ceilToHalfHour(local(14, 31))).toEqual(local(15, 0));
  });

  it("keeps a time already on a half-hour boundary", () => {
    expect(ceilToHalfHour(local(14, 30))).toEqual(local(14, 30));
  });
});

describe("postponeDueAt", () => {
  it("adds the hours and rounds up to the next half hour", () => {
    expect(postponeDueAt(local(13, 2), 1)).toEqual(local(14, 30));
  });

  it("rounds up to the full hour when past the half hour", () => {
    expect(postponeDueAt(local(13, 31), 3)).toEqual(local(17, 0));
  });

  it("keeps a time already on a half-hour boundary", () => {
    expect(postponeDueAt(local(13, 0), 1)).toEqual(local(14, 0));
    expect(postponeDueAt(local(13, 30), 6)).toEqual(local(19, 30));
  });

  it("rounds up leftover seconds", () => {
    expect(postponeDueAt(new Date(2026, 7, 14, 13, 30, 15), 1)).toEqual(
      local(15, 0),
    );
  });

  it("rolls over to the next day", () => {
    expect(postponeDueAt(local(23, 10), 24)).toEqual(local(23, 30, 15));
    expect(postponeDueAt(local(22, 45), 1)).toEqual(local(0, 0, 15));
  });
});

describe("postponeOptions", () => {
  it("counts every option from now, in timeline order", () => {
    expect(postponeOptions(local(13, 2))).toEqual([
      { title: "1 Hour", date: local(14, 30) },
      { title: "3 Hours", date: local(16, 30) },
      { title: "This Evening", date: local(18, 0) },
      { title: "6 Hours", date: local(19, 30) },
      { title: "Tonight", date: local(21, 30) },
      { title: "Tomorrow Morning", date: local(9, 0, 15) },
      { title: "24 Hours", date: local(13, 30, 15) },
    ]);
  });

  it("drops fixed options that are already past", () => {
    const titles = postponeOptions(local(19, 0)).map((o) => o.title);
    expect(titles).not.toContain("This Evening");
    expect(titles).toContain("Tonight");
    expect(titles).toContain("Tomorrow Morning");
  });

  it("keeps the fixed title when a relative option lands on the same time", () => {
    const options = postponeOptions(local(17, 0));
    expect(
      options.filter((o) => o.date.getTime() === local(18, 0).getTime()),
    ).toEqual([{ title: "This Evening", date: local(18, 0) }]);
  });
});
