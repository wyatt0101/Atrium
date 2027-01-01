import assert from "node:assert/strict";
import test from "node:test";
import { weekDates } from "./date";
import { arrange, arrangeSlots, type WeekTask } from "./week-layout";

test("周一至周日跨年及闰日", () => {
  const days = weekDates("2027-01-03");
  assert.equal(days[0], "2026-12-28");
  assert.equal(days[6], "2027-01-03");
  assert.deepEqual(days, weekDates(days[0]));
  assert.equal(weekDates("2024-03-01")[3], "2024-02-29");
});

test("重叠日程并排，首尾相连时复用位置，未排程任务保留在列表", () => {
  const task = (id: number, scheduledStart: number | null, durationMin: number): WeekTask => ({
    id,
    scheduledStart,
    durationMin,
    title: String(id),
    status: "todo",
  });
  const tasks = [
    task(2, 550, 15),
    task(1, 540, 80),
    task(3, 565, 15),
    task(4, 620, 20),
    task(5, null, 60),
    task(6, 1425, 30),
  ];
  const layout = arrange(tasks);
  assert.deepEqual(
    layout.map((x) => [x.task.id, x.lane, x.columns]),
    [
      [1, 0, 2],
      [2, 1, 2],
      [3, 1, 2],
      [4, 0, 1],
      [6, 0, 1],
    ],
  );
  assert.equal(layout.at(-1)?.end, 1440);
});

test("同一时刻开始，拖长第二段超过已完成的第一段时不换列", () => {
  const first: WeekTask = { id: 9, slotId: 11, title: "A", scheduledStart: 660, durationMin: 60, status: "done" };
  for (const durationMin of [30, 60, 75, 120, 45]) {
    const second: WeekTask = { id: 2, slotId: 12, title: "B", scheduledStart: 660, durationMin, status: "todo" };
    for (const input of [[second, first], [first, second]]) {
      assert.deepEqual(arrange(input).map(x => [x.task.title, x.lane, x.columns]), [["A", 0, 2], ["B", 1, 2]]);
    }
  }
});

test("后安排的时间段始终靠右，即使它开始更早或任务更早创建", () => {
  const first: WeekTask = { id: 9, slotId: 11, title: "A", scheduledStart: 660, durationMin: 60, status: "done" };
  for (const scheduledStart of [635, 660, 685]) {
    const next: WeekTask = { id: 1, slotId: 12, title: "B", scheduledStart, durationMin: 30, status: "todo" };
    const layout = arrange([next, first]);
    assert.equal(layout.find(x => x.task.title === "A")?.lane, 0);
    assert.equal(layout.find(x => x.task.title === "B")?.lane, 1);
  }
});

test("日视图新时间段排在所有重叠段右侧，独立时间段恢复全宽", () => {
  const layout = arrangeSlots([
    { id: 3, scheduledStart: 595, durationMin: 45 },
    { id: 2, scheduledStart: 610, durationMin: 20 },
    { id: 1, scheduledStart: 615, durationMin: 30 },
    { id: 4, scheduledStart: 645, durationMin: 30 },
  ]);
  assert.deepEqual(layout.map(x => [x.task.id, x.lane, x.columns]),
    [[3, 2, 3], [2, 1, 3], [1, 0, 3], [4, 0, 1]]);
});
