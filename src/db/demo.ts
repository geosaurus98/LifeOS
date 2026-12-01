/**
 * Demonstration workspace.
 *
 * Every record is stamped `origin: "demo"` with an id starting `demo_`, shown with
 * a visible "Demo" badge, excluded from backups by default and removable in one
 * click. Dates are relative to "today" so the workspace always looks current.
 */
import type { Decision, Goal, Project, Task } from "@/domain/schemas";
import { decisionSchema, goalSchema, projectSchema, taskSchema } from "@/domain/schemas";
import { addDays, nzToInstant } from "@/lib/time";
import { getDb, type LifeOsDatabase } from "./database";
import { saveDashboard } from "./repo";
import { defaultDashboard } from "@/engine/dashboard";

export function buildDemoWorkspace(today: string): { tasks: Task[]; projects: Project[]; goals: Goal[]; decisions: Decision[] } {
  const day = (n: number) => addDays(today, n);
  const at = (n: number, time = "10:00") => nzToInstant(day(n), time).toISOString();
  const base = { origin: "demo" as const };

  const projects: Project[] = [
    projectSchema.parse({
      ...base, id: "demo_p_grad", name: "Graduate engineering applications", category: "career", status: "active", importance: 4,
      description: "Shortlist employers, tailor the CV and submit applications for graduate mechatronics roles.",
      deadline: day(21),
      milestones: [
        { id: "m1", title: "Refresh CV", done: true, weight: 1 },
        { id: "m2", title: "Shortlist 10 employers", done: true, weight: 1 },
        { id: "m3", title: "Tailor cover letters", done: false, weight: 2 },
        { id: "m4", title: "Submit first five applications", done: false, weight: 2 },
      ],
      links: [{ kind: "web", url: "https://example.com/demo/applications", label: "Demo tracking page" }],
      lastActivityAt: at(-1), createdAt: at(-40), updatedAt: at(-1),
    }),
    projectSchema.parse({
      ...base, id: "demo_p_station", name: "Weather node firmware rewrite", category: "agtech", status: "active", importance: 3,
      description: "Move the sensor node to a low-power RTOS and add LoRa uplink.",
      deadline: day(45),
      milestones: [
        { id: "m1", title: "Select RTOS", done: true, weight: 1 },
        { id: "m2", title: "Port sensor drivers", done: false, weight: 3 },
        { id: "m3", title: "Field test", done: false, weight: 2 },
      ],
      repos: ["demo-user/weather-node"],
      lastActivityAt: at(-4), createdAt: at(-60), updatedAt: at(-4),
    }),
    projectSchema.parse({
      ...base, id: "demo_p_trip", name: "South America backpacking", category: "travel", status: "active", importance: 3,
      description: "Three months, Lima to Buenos Aires. Flights, budget and route.",
      deadline: day(75),
      milestones: [
        { id: "m1", title: "Pick route", done: true, weight: 1 },
        { id: "m2", title: "Book flights", done: false, weight: 2 },
        { id: "m3", title: "Vaccinations", done: false, weight: 1 },
      ],
      lastActivityAt: at(-6), createdAt: at(-30), updatedAt: at(-6),
    }),
    projectSchema.parse({
      ...base, id: "demo_p_budget", name: "Savings plan review", category: "finance", status: "active", importance: 3,
      description: "Reconcile spending categories and set a savings rate.",
      lastActivityAt: at(-34), createdAt: at(-90), updatedAt: at(-34),
    }),
    projectSchema.parse({
      ...base, id: "demo_p_gym", name: "Strength block 2", category: "fitness", status: "active", importance: 2,
      milestones: [{ id: "m1", title: "Complete week 4 deload", done: false, weight: 1 }, { id: "m2", title: "Retest squat 1RM", done: false, weight: 1 }],
      lastActivityAt: at(-2), createdAt: at(-28), updatedAt: at(-2),
    }),
    projectSchema.parse({
      ...base, id: "demo_p_course", name: "Embedded systems short course", category: "learning", status: "blocked", importance: 2,
      blockers: ["Waiting on lab board delivery"],
      lastActivityAt: at(-19), createdAt: at(-70), updatedAt: at(-19),
    }),
    projectSchema.parse({
      ...base, id: "demo_p_idea", name: "Personal site redesign", category: "engineering", status: "idea", importance: 1,
      lastActivityAt: at(-50), createdAt: at(-50), updatedAt: at(-50),
    }),
  ];

  const t = (id: string, title: string, extra: Partial<Task> = {}): Task =>
    taskSchema.parse({ ...base, id: `demo_t_${id}`, title, status: "todo", createdAt: at(-8), updatedAt: at(-1), ...extra });

  const tasks: Task[] = [
    t("cover", "Draft cover letter for first shortlisted employer", { projectId: "demo_p_grad", importance: 4, due: day(2), estimateMin: 90, energy: "high", context: "work", status: "doing" }),
    t("cv", "Send CV to two referees for feedback", { projectId: "demo_p_grad", importance: 3, due: day(0), estimateMin: 20, energy: "low", context: "work" }),
    t("driver", "Port IMU driver to the new HAL", { projectId: "demo_p_station", importance: 3, due: day(5), estimateMin: 120, energy: "high", context: "engineering" }),
    t("pcb", "Order revision B PCBs", { projectId: "demo_p_station", importance: 2, due: day(-2), estimateMin: 25, energy: "low", context: "engineering" }),
    t("flights", "Compare flight options to Lima", { projectId: "demo_p_trip", importance: 3, due: day(7), estimateMin: 60, context: "travel" }),
    t("vax", "Book travel clinic appointment", { projectId: "demo_p_trip", importance: 3, due: day(10), estimateMin: 15, energy: "low", context: "errands" }),
    t("spend", "Categorise last month's uncategorised transactions", { projectId: "demo_p_budget", importance: 2, due: day(-5), estimateMin: 45, context: "finance" }),
    t("gym", "Upper body session", { projectId: "demo_p_gym", importance: 2, scheduled: day(0), estimateMin: 60, energy: "medium", context: "fitness" }),
    t("groceries", "Weekly groceries", { due: day(1), estimateMin: 45, context: "errands", recurrence: { freq: "weekly", interval: 1, weekdays: [6] } }),
    t("admin", "Renew car registration", { importance: 2, due: day(12), estimateMin: 15, energy: "low", context: "errands" }),
    t("hike", "Plan Sunday hike with friends", { importance: 2, due: day(3), estimateMin: 30, context: "social" }),
    t("inbox1", "Look into gym-bag replacement", { status: "inbox", importance: 1 }),
    t("inbox2", "Idea: log commute podcasts as learning", { status: "inbox", importance: 1 }),
    t("blocked", "Run lab exercise 3", { projectId: "demo_p_course", dependsOn: ["demo_t_board"], importance: 2, estimateMin: 90, energy: "high" }),
    t("board", "Chase lab board delivery", { projectId: "demo_p_course", importance: 2, due: day(-1), estimateMin: 10, energy: "low", context: "errands" }),
    t("done1", "Shortlist employers", { projectId: "demo_p_grad", status: "done", completedAt: at(-2), importance: 3, updatedAt: at(-2) }),
    t("done2", "Pick final trip route", { projectId: "demo_p_trip", status: "done", completedAt: at(-3), importance: 2, updatedAt: at(-3) }),
    t("done3", "Select RTOS", { projectId: "demo_p_station", status: "done", completedAt: at(-1), importance: 3, updatedAt: at(-1) }),
    t("done4", "Lower body session", { projectId: "demo_p_gym", status: "done", completedAt: at(-2, "18:00"), importance: 2, updatedAt: at(-2) }),
  ];

  const goals: Goal[] = [
    goalSchema.parse({ ...base, id: "demo_g_career", title: "Secure a graduate engineering role", area: "career", targetDate: day(120), projectIds: ["demo_p_grad"], milestones: [{ id: "m1", title: "Ten tailored applications", done: false, due: day(40), weight: 2 }, { id: "m2", title: "Three interviews", done: false, due: day(80), weight: 2 }], createdAt: at(-60), updatedAt: at(-1) }),
    goalSchema.parse({ ...base, id: "demo_g_travel", title: "Backpack South America", area: "travel", targetDate: day(180), projectIds: ["demo_p_trip"], createdAt: at(-30), updatedAt: at(-6) }),
    goalSchema.parse({ ...base, id: "demo_g_fit", title: "Squat 1.5× bodyweight", area: "fitness", targetDate: day(90), projectIds: ["demo_p_gym"], milestones: [{ id: "m1", title: "Hit 120 kg", done: true, weight: 1 }, { id: "m2", title: "Hit 130 kg", done: false, weight: 1 }], createdAt: at(-120), updatedAt: at(-2) }),
    goalSchema.parse({ ...base, id: "demo_g_fin", title: "Save a 6-month buffer", area: "finance", targetDate: day(30), createdAt: at(-150), updatedAt: at(-34) }),
    goalSchema.parse({ ...base, id: "demo_g_learn", title: "Finish embedded systems course", area: "learning", targetDate: day(100), projectIds: ["demo_p_course"], createdAt: at(-70), updatedAt: at(-19) }),
  ];

  const decisions: Decision[] = [
    decisionSchema.parse({ ...base, id: "demo_d_city", title: "Which city to base myself in for the graduate search", context: "Compare Wellington, Christchurch and Auckland on salary, cost of living and network.", dueBy: day(6), decisionLabUrl: "https://example.com/demo/decisionlab/city", projectId: "demo_p_grad", createdAt: at(-10), updatedAt: at(-10) }),
    decisionSchema.parse({ ...base, id: "demo_d_route", title: "Overland vs flights between Cusco and La Paz", dueBy: day(-3), projectId: "demo_p_trip", createdAt: at(-14), updatedAt: at(-14) }),
    decisionSchema.parse({ ...base, id: "demo_d_savings", title: "Where to hold the emergency fund", dueBy: null, createdAt: at(-20), updatedAt: at(-20) }),
  ];

  return { tasks, projects, goals, decisions };
}

export async function loadDemoWorkspace(today: string, db: LifeOsDatabase = getDb()): Promise<void> {
  const w = buildDemoWorkspace(today);
  await db.transaction("rw", [db.tasks, db.projects, db.goals, db.decisions], async () => {
    await db.tasks.bulkPut(w.tasks);
    await db.projects.bulkPut(w.projects);
    await db.goals.bulkPut(w.goals);
    await db.decisions.bulkPut(w.decisions);
  });
  // Show the optional cards too so the demo exercises the whole dashboard.
  const cfg = defaultDashboard();
  await saveDashboard({ ...cfg, cards: cfg.cards.map((c) => ({ ...c, visible: true })) }, db);
}
