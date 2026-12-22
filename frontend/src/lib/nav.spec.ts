import { describe, expect, it } from "vitest";
import { visibleNavForRole } from "./nav";

const hrefs = (role: Parameters<typeof visibleNavForRole>[0], idle: boolean) =>
  visibleNavForRole(role, idle).map((i) => i.href);

describe("visibleNavForRole", () => {
  it("platform-idle super_admin sees dashboard + platform only", () => {
    expect(hrefs("super_admin", true)).toEqual(["/dashboard", "/platform/centers"]);
  });

  it("super_admin acting on a center never sees platform items", () => {
    const items = hrefs("super_admin", false);
    expect(items).not.toContain("/platform/centers");
    expect(items).toContain("/dashboard");
    expect(items).toContain("/students");
    expect(items).toContain("/payments");
  });

  it("non-super roles always see tenant nav, never platform", () => {
    for (const role of ["admin", "teacher", "student", "parent"] as const) {
      expect(hrefs(role, false)).not.toContain("/platform/centers");
      expect(hrefs(role, false)).toContain("/dashboard");
    }
    expect(hrefs("admin", false)).toContain("/students");
    expect(hrefs("student", false)).not.toContain("/students");
  });
});
