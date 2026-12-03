import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoApi, uploadVideo } from "./api";
import { readVideo, resetDemo } from "./store";
import {
  emptyAssessment,
  CONSENT_VERSION,
  type Patient,
  type Assessment,
  type User,
  type Dashboard,
  type MedicalContact,
  type Article,
  type ClinicalPolicy,
} from "@paso/contracts";
import type { Matrix } from "./store";
import type { VideoRecord } from "../components/Videos";
function memoryStorage() {
  const data: Record<string, string> = {};
  return new Proxy(data, {
    get(target, key) {
      if (key === "getItem") return (k: string) => target[k] ?? null;
      if (key === "setItem")
        return (k: string, v: string) => {
          target[k] = String(v);
        };
      if (key === "removeItem") return (k: string) => delete target[k];
      return Reflect.get(target, key);
    },
  });
}
vi.stubGlobal("sessionStorage", memoryStorage());
vi.stubGlobal("localStorage", memoryStorage());
const send = (method: string, body: unknown) => ({
  method,
  body: JSON.stringify(body),
});
const login = (role = "nurse") =>
  demoApi<User>(
    "/auth/login",
    send("POST", { email: role + "@demo.cauca.co", password: "Cauca2026!" }),
  );
beforeEach(async () => {
  await resetDemo();
  await login();
});
describe("Demo local completa", () => {
  it("inicia con ejemplos ficticios y resume el estado", async () => {
    const patients = await demoApi<Patient[]>("/patients");
    expect(patients).toHaveLength(6);
    expect(patients.every((p) => p.document.startsWith("DEMO-"))).toBe(true);
    const dash = await demoApi<Dashboard>("/dashboard");
    expect(dash.assessments).toBe(6);
  });
  it("guarda una valoración, exige consentimiento y conserva la foto para revisión", async () => {
    const [p] = await demoApi<Patient[]>("/patients");
    const input = emptyAssessment(p.id);
    input.clientRequestId = crypto.randomUUID();
    await expect(demoApi("/assessments", send("POST", input))).rejects.toThrow(
      "autorización",
    );
    input.photos = [
      {
        id: crypto.randomUUID(),
        side: "left",
        caption: "Imagen sintética",
        dataUrl: "data:image/png;base64,iVBORw0KGgo=",
      },
    ];
    input.consent = {
      accepted: true,
      photosAccepted: false,
      version: CONSENT_VERSION,
    };
    await expect(demoApi("/assessments", send("POST", input))).rejects.toThrow(
      "autorización",
    );
    input.consent.photosAccepted = true;
    const a = await demoApi<Assessment>("/assessments", send("POST", input));
    expect(a.consentReceipt?.text).toContain("autoriza");
    await login("specialist");
    const stored = await demoApi<Assessment>("/assessments/" + a.id);
    expect(stored.photos).toEqual(input.photos);
    const reviewed = await demoApi<Assessment>(
      "/assessments/" + a.id + "/reviews",
      send("POST", {
        decision: "agree",
        observations: "Revisión de prueba completa.",
      }),
    );
    expect(reviewed.reviews).toHaveLength(1);
  });
  it("no duplica reenvíos y rechaza cambiar el contenido de una misma solicitud", async () => {
    const [p] = await demoApi<Patient[]>("/patients");
    const input = {
      ...emptyAssessment(p.id),
      clientRequestId: crypto.randomUUID(),
      consent: {
        accepted: true,
        photosAccepted: false,
        version: CONSENT_VERSION,
      },
    };
    const first = await demoApi<Assessment>(
      "/assessments",
      send("POST", input),
    );
    const second = await demoApi<Assessment>(
      "/assessments",
      send("POST", input),
    );
    expect(second.id).toBe(first.id);
    await expect(
      demoApi("/assessments", send("POST", { ...input, notes: "Otra nota" })),
    ).rejects.toThrow("clave");
  });
  it("mantiene los límites de perfil", async () => {
    await expect(demoApi("/manage/matrix")).rejects.toMatchObject({
      status: 403,
    });
    await login("specialist");
    for (const path of ["/contacts", "/content/matrix", "/manage/videos"])
      await expect(demoApi(path)).rejects.toMatchObject({ status: 403 });
    await login("admin");
    await expect(demoApi("/assessments")).rejects.toMatchObject({
      status: 403,
    });
  });
  it("controla versiones y elimina paciente junto con sus valoraciones", async () => {
    await login("admin");
    const [p] = await demoApi<Patient[]>("/patients");
    const { id, createdAt, ...fields } = p;
    const updated = await demoApi<Patient>(
      "/patients/" + id,
      send("PATCH", { ...fields, name: "Paciente editado · DEMO" }),
    );
    expect(updated.version).toBe(2);
    await expect(
      demoApi("/patients/" + id, send("DELETE", { version: 1 })),
    ).rejects.toMatchObject({ status: 409 });
    await demoApi("/patients/" + id, send("DELETE", { version: 2 }));
    await login();
    expect(await demoApi("/assessments?patientId=" + id)).toEqual([]);
  });
  it("guarda video y metadatos juntos, lo recupera y elimina", async () => {
    await login("admin");
    const video = await demoApi<VideoRecord>(
      "/manage/videos",
      send("POST", { title: "Video de prueba", step: 4 }),
    );
    const file = new File(["demo-video"], "prueba.webm", {
      type: "video/webm",
    });
    await uploadVideo(video.id, file, 1);
    expect((await readVideo(video.id)).size).toBe(file.size);
    await expect(uploadVideo(video.id, file, 1)).rejects.toMatchObject({
      status: 409,
    });
    await login();
    expect(
      (await demoApi<VideoRecord[]>("/manage/videos")).find(
        (v) => v.id === video.id,
      )?.available,
    ).toBe(true);
    await login("admin");
    await demoApi("/manage/videos/" + video.id, send("DELETE", { version: 2 }));
    await expect(readVideo(video.id)).rejects.toThrow("no está disponible");
  });
  it("permite editar guías sin modificar la semilla y restaurar los ejemplos", async () => {
    await login("admin");
    const m = await demoApi<Matrix>("/manage/matrix");
    const sheet = m.sheets.find((s) => s.name === "Inicio")!;
    const original = sheet.rows.length;
    await demoApi(
      "/manage/matrix",
      send("PATCH", {
        version: 1,
        sheet: "Inicio",
        row: ["Ficha de prueba", "Contenido de prueba"],
      }),
    );
    await expect(
      demoApi(
        "/manage/matrix",
        send("PATCH", { version: 1, sheet: "Inicio", row: ["Otra", "Otro"] }),
      ),
    ).rejects.toMatchObject({ status: 409 });
    await resetDemo();
    await login("admin");
    const reset = await demoApi<Matrix>("/manage/matrix");
    expect(reset.version).toBe(1);
    expect(reset.sheets.find((s) => s.name === "Inicio")?.rows.length).toBe(
      original,
    );
  });
  it("edita contactos, artículos y política y registra auditoría", async () => {
    await login("admin");
    const [c] = await demoApi<MedicalContact[]>("/contacts");
    const { id, updatedAt, ...fields } = c;
    const edited = await demoApi<MedicalContact>(
      "/contacts/" + id,
      send("PATCH", fields),
    );
    expect(edited.version).toBe(2);
    const [a] = await demoApi<Article[]>("/content/articles");
    const { id: articleId, updatedAt: _, ...article } = a;
    expect(
      (
        await demoApi<Article>(
          "/content/articles/" + articleId,
          send("PATCH", article),
        )
      ).version,
    ).toBe(2);
    const p = await demoApi<ClinicalPolicy>("/content/policy");
    const { algorithmVersion, updatedAt: __, ...policy } = p;
    expect(
      (await demoApi<ClinicalPolicy>("/content/policy", send("PATCH", policy)))
        .version,
    ).toBe(2);
    expect((await demoApi<unknown[]>("/audit")).length).toBe(3);
  });
  it("serializa escrituras concurrentes sin perder registros", async () => {
    const [p] = await demoApi<Patient[]>("/patients");
    const { id, version, createdAt, ...input } = p;
    await Promise.all(
      [1, 2, 3].map((i) =>
        demoApi("/patients", send("POST", { ...input, document: "TEST-" + i })),
      ),
    );
    expect(await demoApi<Patient[]>("/patients")).toHaveLength(9);
  });
  it("permite calcular el resultado sin consentimiento antes de finalizar", async () => {
    const [p] = await demoApi<Patient[]>("/patients");
    const result = await demoApi<{ category: string }>(
      "/assessments/preview",
      send("POST", {
        ...emptyAssessment(p.id),
        clientRequestId: crypto.randomUUID(),
      }),
    );
    expect(result.category).toBe("INCOMPLETE");
  });
});
