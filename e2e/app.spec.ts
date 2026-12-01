import { expect, test, type Page } from "@playwright/test";
import { PDFDocument, rgb } from "pdf-lib";

/** No horizontal scrolling and no uncaught errors on the page. */
async function healthy(page: Page, errors: string[]) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "horizontal overflow").toBeLessThanOrEqual(1);
  expect(errors, "page errors").toEqual([]);
}

function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  // A script blocked by the Content-Security-Policy (src/proxy.ts) is a bug too.
  page.on("console", m => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  return errors;
}

// The first-visit tour (components/shell/Welcome.tsx) opens over the demo workspace and would
// block clicks, so tests start as a returning visitor. One test below checks the tour itself.
test.beforeEach(async ({ context }, info) => {
  if (info.title.includes("welcome tour")) return;
  await context.addInitScript(() => { try { localStorage.setItem("tf-welcome-done", "1"); } catch { /* ignore */ } });
});

test.describe("public pages", () => {
  test("login links to the terms and the privacy policy", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/login");
    await expect(page.getByRole("button", { name: "Intră în cont" })).toBeVisible();
    await page.getByRole("link", { name: "Politica de confidențialitate" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Politica de confidențialitate" })).toBeVisible();
    await healthy(page, errors);
  });

  test("legal pages follow the chosen language", async ({ page, context }) => {
    await context.addCookies([{ name: "tf_lang", value: "en", url: "http://localhost:3210" }]);
    await page.goto("/terms");
    await expect(page.getByRole("heading", { level: 1, name: "Terms of use" })).toBeVisible();
    await context.addCookies([{ name: "tf_lang", value: "ru", url: "http://localhost:3210" }]);
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { level: 1, name: "Политика конфиденциальности" })).toBeVisible();
  });

  test("pages send a nonce-based script policy and still run their scripts", async ({ page, context }) => {
    const errors = trackErrors(page);
    // "system" theme renders the one inline script of our own, which must carry the nonce.
    await context.addCookies([{ name: "tf-theme", value: "system", url: "http://localhost:3210" }]);
    const res = await page.goto("/login");
    const csp = res?.headers()["content-security-policy"] ?? "";
    expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(csp).toContain("frame-ancestors 'none'");
    const nonce = /'nonce-([^']+)'/.exec(csp)![1];
    const inline = await page.locator("script:not([src])").evaluateAll(els => els.map(e => (e as HTMLScriptElement).nonce));
    expect(inline.length).toBeGreaterThan(0);
    for (const n of inline) expect(n).toBe(nonce);
    // Hydrated: the form reacts.
    await page.getByLabel("Email").fill("a@b.md");
    await expect(page.getByLabel("Email")).toHaveValue("a@b.md");
    await healthy(page, errors);
  });

  test("public page lets a visitor book a free time", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/p/demo");
    const picker = page.getByTestId("slot-picker");
    await expect(picker).toBeVisible();
    await picker.getByRole("radio").first().click();
    await expect(picker.getByRole("radio").first()).toHaveAttribute("aria-checked", "true");
    await page.locator("#su-name").fill("Ion Popescu");
    await page.locator("#su-email").fill("ion@example.md");
    await page.getByRole("button", { name: "Rezervă ora" }).click();
    await expect(page.getByText(/este rezervată pentru tine/)).toBeVisible();
    await healthy(page, errors);
  });

  test("register asks to accept the terms", async ({ page }) => {
    await page.goto("/register");
    await expect(page.getByText("Creând contul, accepți")).toBeVisible();
  });
});

test.describe("teacher workspace (demo)", () => {
  test("welcome tour opens on the first visit and closes", async ({ page }) => {
    await page.goto("/dashboard");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /închide/i }).click();
    await expect(dialog).toBeHidden();
  });

  for (const path of ["/dashboard", "/calendar", "/students", "/courses", "/homework", "/messages", "/payments", "/classroom", "/settings", "/quizzes", "/billing", "/library"]) {
    test(`${path} renders`, async ({ page }) => {
      const errors = trackErrors(page);
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      await expect(page.locator("h1").first()).toBeVisible();
      await healthy(page, errors);
    });
  }

  test("calendar opens the new lesson form with weekly repeat", async ({ page }) => {
    await page.goto("/calendar?new=1");
    await expect(page.getByRole("heading", { name: "Programează o lecție" })).toBeVisible();
    await expect(page.getByLabel("Repetă săptămânal")).toBeVisible();
    await expect(page.getByLabel("Data")).toBeVisible();
  });

  test("messages show a conversation with student and parent tabs", async ({ page }) => {
    await page.goto("/messages");
    const first = page.locator('a[href^="/messages?student="]').first();
    await first.click();
    await expect(page.getByRole("link", { name: "Cu părinții" })).toBeVisible();
  });

  test("homework review shows the student's submission from the full rows", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/homework?status=submitted");
    await page.locator('a[href*="review="]').first().click();
    await expect(page.getByLabel("Feedback pentru elev")).toBeVisible();
    await healthy(page, errors);
  });

  test("billing lists the daily AI requests of each plan", async ({ page }) => {
    await page.goto("/billing");
    await expect(page.getByText("10 cereri AI pe zi")).toBeVisible();
    await expect(page.getByText("250 de cereri AI pe zi")).toBeVisible();
  });

  test("lesson room: the teacher records the board and replays it", async ({ page, isMobile }) => {
    test.skip(isMobile, "recording is checked on desktop");
    const errors = trackErrors(page);
    await page.goto("/classroom");
    await page.locator('a[href^="/classroom/"]').first().click();
    await page.getByRole("button", { name: "Înregistrează lecția" }).click();
    await expect(page.getByTestId("recording-time")).toBeVisible();
    await expect(page.getByTestId("board-recording")).toBeVisible();
    const box = (await page.locator("canvas").first().boundingBox())!;
    await page.mouse.move(box.x + 60, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + 300, box.y + 200, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: "Oprește înregistrarea" }).click();
    await expect(page.getByTestId("recording-video")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("board-recording")).toBeHidden();
    await healthy(page, errors);
  });

  test("lesson room: the teacher draws on the whiteboard, undoes and redoes", async ({ page, isMobile }) => {
    test.skip(isMobile, "drawing is checked with a mouse on desktop");
    const errors = trackErrors(page);
    await page.goto("/classroom");
    await page.locator('a[href^="/classroom/"]').first().click();
    await expect(page.getByRole("button", { name: "Intră în apel" })).toBeVisible();
    await page.getByRole("button", { name: "Dreptunghi" }).click();
    await page.getByRole("radio", { name: "Roșu" }).click();
    await expect(page.getByRole("radio", { name: "Roșu" })).toHaveAttribute("aria-checked", "true");
    const box = (await page.locator("canvas").first().boundingBox())!;
    const undo = page.getByRole("button", { name: /Anulează/ }).first();
    const redo = page.getByRole("button", { name: /Refă/ }).first();
    await expect(undo).toBeDisabled();
    await page.mouse.move(box.x + 80, box.y + 80);
    await page.mouse.down();
    await page.mouse.move(box.x + 260, box.y + 200, { steps: 8 });
    await page.mouse.up();
    await expect(undo).toBeEnabled();
    await undo.click();
    await expect(redo).toBeEnabled();
    await healthy(page, errors);
  });

  test("lesson room: the teacher presents a PDF on the whiteboard", async ({ page, isMobile }) => {
    test.skip(isMobile, "presentation is checked on desktop");
    const errors = trackErrors(page);
    const pdf = await PDFDocument.create();
    for (const c of [rgb(0.9, 0.2, 0.3), rgb(0.2, 0.4, 0.9)]) {
      const p = pdf.addPage([800, 450]);
      p.drawRectangle({ x: 40, y: 40, width: 720, height: 370, color: c });
    }
    const buffer = Buffer.from(await pdf.save());
    await page.goto("/classroom");
    await page.locator('a[href^="/classroom/"]').first().click();
    await page.getByTestId("deck-input").setInputFiles({ name: "lectia.pdf", mimeType: "application/pdf", buffer });
    await expect(page.getByTestId("deck-page")).toHaveText("Slide 1 din 2", { timeout: 20_000 });
    await page.getByRole("button", { name: "Slide-ul următor" }).click();
    await expect(page.getByTestId("deck-page")).toHaveText("Slide 2 din 2");
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByTestId("deck-page")).toHaveText("Slide 1 din 2");
    await page.getByRole("button", { name: "Indicator laser (X)" }).click();
    const box = (await page.locator("canvas").first().boundingBox())!;
    await page.mouse.move(box.x + 200, box.y + 150, { steps: 5 });
    await expect(page.locator("canvas").first()).toHaveAttribute("data-strokes", "0");
    await page.getByRole("button", { name: "Închide prezentarea" }).click();
    await expect(page.getByTestId("deck-bar")).toBeHidden();
    await healthy(page, errors);
  });

  test("settings offer the data download and account deletion", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("link", { name: "Descarcă datele mele" })).toBeVisible();
    await page.getByText("Șterge contul", { exact: true }).click();
    await expect(page.getByRole("button", { name: "Șterge contul definitiv" })).toBeDisabled();
  });
});

test.describe("portals (demo)", () => {
  for (const path of ["/student", "/student/profile", "/parent", "/parent/profile"]) {
    test(`${path} renders`, async ({ page }) => {
      const errors = trackErrors(page);
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      await healthy(page, errors);
    });
  }

  test("student sees the class leaderboard with their own place", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/student/achievements");
    const board = page.getByTestId("leaderboard");
    await expect(board).toBeVisible();
    await expect(board.locator("[aria-current=true]")).toContainText("Daniel P.");
    await page.getByRole("link", { name: "Tot timpul" }).click();
    await expect(page).toHaveURL(/p=all/);
    await healthy(page, errors);
  });

  test("teacher opens the leaderboard from the students page", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/students");
    await page.getByRole("link", { name: "Clasament" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Clasament" })).toBeVisible();
    await expect(page.getByTestId("leaderboard")).toContainText("Maria Ciobanu");
    await healthy(page, errors);
  });
});

test.describe("monthly report PDF (demo)", () => {
  test("parent downloads the report of last month", async ({ page }) => {
    await page.goto("/parent");
    const link = page.getByRole("link", { name: /PDF$/ }).first();
    await expect(link).toBeVisible();
    const res = await page.request.get((await link.getAttribute("href"))!);
    expect(res.headers()["content-type"]).toBe("application/pdf");
    expect((await res.body()).subarray(0, 5).toString()).toBe("%PDF-");
  });

  test("teacher downloads a student's report", async ({ request }) => {
    const html = await (await request.get("/students")).text();
    const id = /\/students\?edit=([0-9a-z-]+)/.exec(html)?.[1];
    expect(id).toBeTruthy();
    const res = await request.get(`/students/report?student=${id}&format=pdf`);
    expect(res.ok()).toBe(true);
    expect(res.headers()["content-disposition"]).toMatch(/attachment; filename="Raport-.*\.pdf"/);
  });
});

test.describe("endpoints", () => {
  test("data export answers in demo mode", async ({ request }) => {
    const res = await request.get("/account/export");
    expect(res.ok()).toBe(true);
    expect((await res.json()).demo).toBe(true);
  });

  test("AI test builder refuses without a configured backend", async ({ request }) => {
    const res = await request.post("/api/ai/quiz", { data: { action: "assist", question: {}, command: "x" } });
    expect(res.status()).toBe(503);
    expect(typeof (await res.json()).error).toBe("string");
  });

  test("cron jobs refuse without the secret", async ({ request }) => {
    for (const path of ["/api/cron/reminders", "/api/cron/lesson-push", "/api/cron/parent-reports", "/api/cron/recordings"]) {
      expect([401, 503]).toContain((await request.get(path, { headers: { Authorization: "Bearer wrong" } })).status());
    }
  });

  test("browser error reports are accepted and odd ones dropped", async ({ request }) => {
    expect((await request.post("/api/client-error", { data: { message: "e2e test", path: "/x" } })).status()).toBe(204);
    expect((await request.post("/api/client-error", { data: "not json" })).status()).toBe(204);
  });
});
