import { describe, expect, test } from "vite-plus/test";
import { appNavigation, programmeTopics } from "../app/ui-types/nav";

const items = [
  { id: "dashboard", to: "/dashboard", label: "Dashboard" },
  { id: "progress", to: "/progress", label: "Progress" },
  { id: "reviews", to: "/reviews", label: "Reviews" },
  { id: "grills", to: "/grills", label: "Grills" },
  { id: "settings", to: "/settings", label: "Settings" },
];

describe.each([
  ["en", ""],
  ["ru", "/ru"],
])("%s app navigation", (_locale, prefix) => {
  test.each([
    ["/dashboard", "dashboard", "Dashboard"],
    ["/progress", "progress", "Progress"],
    ["/reviews", "reviews", "Reviews"],
    ["/grills", "grills", "Grills"],
    ["/settings", "settings", "Settings"],
    ["/reviews/redelivery/practice", "reviews", "Reviews"],
  ])("%s selects the %s section", (path, current, label) => {
    expect(appNavigation(prefix + path, items)).toEqual({
      current,
      currentTrack: undefined,
      crumbs: [{ label }],
    });
  });

  test("a Grill session links back to the Grills list", () => {
    expect(appNavigation(prefix + "/grills/recall", items)).toEqual({
      current: "grills",
      currentTrack: undefined,
      crumbs: [{ label: "Grills", to: "/grills" }],
    });
  });

  test.each(["", "/audit", "/analytics", "/codes"])(
    "a Track selects its rail entry without repeating its title on %s",
    (suffix) => {
      expect(appNavigation(prefix + "/tracks/queues" + suffix, items)).toEqual({
        current: undefined,
        currentTrack: "queues",
        crumbs: [],
      });
    },
  );

  test.each(["/", "/topics/redelivery", "/lessons/guarantees", "/reviews-archive"])(
    "%s clears the selection and breadcrumbs",
    (path) => {
      expect(appNavigation(prefix + path, items)).toEqual({
        current: undefined,
        currentTrack: undefined,
        crumbs: [],
      });
    },
  );
});

test("a legacy English dashboard URL still selects the dashboard", () => {
  expect(appNavigation("/en/dashboard", items)).toEqual({
    current: "dashboard",
    currentTrack: undefined,
    crumbs: [{ label: "Dashboard" }],
  });
});

test("programme search keeps study order, Topic context and matching Lessons", () => {
  const topics = [
    { id: "two", title: "Timers", level: 0 },
    { id: "one", title: "События", level: 1 },
  ];
  const lessons = [
    { id: "l1", topicId: "one", title: "Вызов", read: true },
    { id: "l2", topicId: "one", title: "Обработка", read: false },
  ];
  const outline = { topics, programme: lessons, edges: [{ from: "one", to: "two" }] };
  expect(programmeTopics(outline, "").map((t) => t.id)).toEqual(["one", "two"]);
  expect(programmeTopics(outline, "  СОБЫТИЯ ")).toMatchObject([{ id: "one", lessons }]);
  expect(programmeTopics(outline, "выз")).toMatchObject([{ id: "one", lessons: [lessons[0]] }]);
  // Filtering by a Topic or a Lesson never renumbers the programme.
  expect(programmeTopics(outline, "timers")).toMatchObject([
    { id: "two", ordinal: 2, lessons: [] },
  ]);
  expect(programmeTopics(outline, "выз")[0]?.ordinal).toBe(1);
  expect(programmeTopics(outline, "unknown")).toEqual([]);
});
