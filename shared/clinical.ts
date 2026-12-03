import { z } from "zod";
import {
  assessmentSchema,
  patientSchema,
  articleSchema,
  medicalContactSchema,
  policySchema,
  reviewSchema,
  CONSENT_TEXT,
  PHOTO_CONSENT_TEXT,
  type User,
  type Role,
  type Assessment,
} from "./contracts";
import { RiskEngine } from "./risk-engine";
import type { ClinicalState } from "./demo-state";
import { ApiError } from "./api-error";
const engine = new RiskEngine();
export function fail(message: string, status = 400): never {
  throw new ApiError(message, status);
}
export function find<T extends { id: string }>(list: readonly T[], id: string): T {
  return list.find((x) => x.id === id) ?? fail("Registro no encontrado.", 404);
}
export function version(old: { version: number }, input: { version?: number }) {
  if (old.version !== input.version)
    fail("El registro cambió. Recarga antes de guardar.", 409);
}
function roles(user: User, ...allowed: Role[]) {
  if (!allowed.includes(user.role))
    fail("Esta función no corresponde a este perfil.", 403);
}
export function audit(s: ClinicalState, u: User, action: string, entityId: string, recordedAt: string) {
  s.audit.unshift({
    id: crypto.randomUUID(),
    actorId: u.id,
    actorName: u.name,
    action,
    entityId,
    createdAt: recordedAt,
    details: "Espacio de demostración",
  });
  s.audit = s.audit.slice(0, 200);
}
const videoSchema = z
  .object({
    title: z.string().trim().min(3).max(180),
    step: z.number().int().min(0).max(6),
    version: z.number().int().positive().optional(),
  })
  .strict();
const rowSchema = z
  .object({
    version: z.number().int().positive(),
    sheet: z.string(),
    index: z.number().int().nonnegative().optional(),
    row: z
      .array(z.union([z.string().max(8000), z.number(), z.null()]))
      .max(30)
      .nullable(),
  })
  .strict();

export interface ClinicalRequest {
  path: string;
  method: string;
  body: unknown;
}
type ClinicalContext = { id?: string; occurredAt?: string; deleteVideo?: (id: string) => void };

export function clinicalApi<T>(
  s: ClinicalState,
  user: User,
  request: ClinicalRequest,
  context: ClinicalContext = {},
): T {
  try {
    const url = new URL(request.path, "https://demo.local");
    const [section, id, extra] = url.pathname.split("/").filter(Boolean);
    const method = request.method;
    const body = request.body as Record<string, unknown> & { version?: number };
    const now = () => context.occurredAt ?? new Date().toISOString();
    const uid = () => context.id ?? crypto.randomUUID();
    if (section === "patients") {
      if (method === "GET")
        return (id ? find(s.patients, id) : s.patients) as T;
      roles(
        user,
        ...(method === "POST"
          ? (["nurse", "admin"] as Role[])
          : (["admin"] as Role[])),
      );
      const old = id ? find(s.patients, id) : undefined;
      if (old) version(old, body);
      if (method === "DELETE" && old) {
        s.patients = s.patients.filter((p) => p.id !== id);
        s.assessments = s.assessments.filter((a) => a.patientId !== id);
        audit(s, user, "patient.deleted", id, now());
        return { ok: true } as T;
      }
      if (method !== "POST" && method !== "PATCH")
        fail("Operación no disponible.");
      const { version: _, ...fields } = body,
        input = patientSchema.parse(fields);
      const birth = new Date(`${input.birthDate}T12:00:00Z`), today = new Date();
      if (!Number.isFinite(birth.getTime()) || birth.toISOString().slice(0,10) !== input.birthDate) fail('Fecha de nacimiento inválida.');
      let age = today.getUTCFullYear() - birth.getUTCFullYear();
      if (today.getUTCMonth() < birth.getUTCMonth() || (today.getUTCMonth() === birth.getUTCMonth() && today.getUTCDate() < birth.getUTCDate())) age--;
      if (age < 18 || age > 120) fail('Este prototipo se limita a personas adultas de 18 a 120 años.');
      if (input.diabetesYears > age) fail('La duración de diabetes no puede superar la edad.');
      if (
        s.patients.some((p) => p.document === input.document && p.id !== id)
      )
        fail("Ya existe un paciente con este documento.", 409);
      const p = {
        ...input,
        id: old?.id ?? uid(),
        createdAt: old?.createdAt ?? now(),
        version: (old?.version ?? 0) + 1,
      };
      s.patients = s.patients.filter((x) => x.id !== p.id);
      s.patients.unshift(p);
      audit(s, user, "patient.saved", p.id, now());
      return p as T;
    }
    if (section === "assessments") {
      roles(user, "nurse", "specialist");
      if (method === "GET")
        return (
          id
            ? find(s.assessments, id)
            : s.assessments.filter(
                (a) =>
                  !url.searchParams.get("patientId") ||
                  a.patientId === url.searchParams.get("patientId"),
              )
        ) as T;
      if (method !== "POST") fail("Operación no disponible.");
      if (extra === "reviews") {
        roles(user, "specialist");
        const a = find(s.assessments, id);
        if (a.authorId === user.id)
          fail("La revisión corresponde a otro profesional.");
        a.reviews.push({
          ...reviewSchema.parse(body),
          id: uid(),
          userId: user.id,
          userName: user.name,
          createdAt: now(),
        });
        audit(s, user, "assessment.reviewed", a.id, now());
        return a as T;
      }
      roles(user, "nurse");
      const input = assessmentSchema.parse(body);
      find(s.patients, input.patientId);
      if (id === "preview") return engine.evaluate(input, s.policy) as T;
      if (id) fail("Operación no disponible.", 404);
      if (
        !input.consent?.accepted ||
        (input.photos?.length && !input.consent.photosAccepted)
      )
        fail(
          "Se requiere la autorización del paciente para finalizar y adjuntar fotos.",
        );
      for (const photo of input.photos ?? []) {
        const bytes = atob(photo.dataUrl.split(",")[1]);
        const jpeg =
          bytes.charCodeAt(0) === 255 &&
          bytes.charCodeAt(1) === 216 &&
          bytes.charCodeAt(2) === 255;
        const png = [137, 80, 78, 71, 13, 10, 26, 10].every(
          (b, i) => bytes.charCodeAt(i) === b,
        );
        if (
          bytes.length > 625000 ||
          (!jpeg && !png) ||
          jpeg !== photo.dataUrl.startsWith("data:image/jpeg;")
        )
          fail(
            "Fotografía inválida. Usa JPEG o PNG, máximo 600 KB por imagen.",
          );
      }
      const old = s.assessments.find(
        (a) => a.clientRequestId === input.clientRequestId,
      );
      if (old) {
        const keys = [
          "patientId",
          "clientRequestId",
          "history",
          "left",
          "right",
          "notes",
          "photos",
          "consent",
        ] as const;
        if (
          old.authorId !== user.id ||
          keys.some(
            (k) => JSON.stringify(old[k]) !== JSON.stringify(input[k]),
          )
        )
          fail("La clave de envío ya está asociada a otra valoración.", 409);
        return old as T;
      }
      const a: Assessment = {
        ...input,
        id: uid(),
        authorId: user.id,
        authorName: user.name,
        createdAt: now(),
        result: engine.evaluate(input, s.policy),
        reviews: [],
        policyVersion: s.policy.version,
        consentReceipt: {
          recordedAt: now(),
          recordedBy: user.name,
          text: CONSENT_TEXT,
          ...(input.photos?.length ? { photoText: PHOTO_CONSENT_TEXT } : {}),
        },
      };
      s.assessments.unshift(a);
      audit(s, user, "assessment.created", a.id, now());
      return a as T;
    }
    if (section === "dashboard" && method === "GET") {
      roles(user, "nurse", "specialist");
      const distribution = {
        R0: 0,
        R1: 0,
        R2: 0,
        R3: 0,
        ACTIVE: 0,
        INCOMPLETE: 0,
      };
      s.assessments.forEach((a) => distribution[a.result.category]++);
      return {
        patients: s.patients.length,
        assessments: s.assessments.length,
        pendingReviews: s.assessments.filter((a) => !a.reviews.length).length,
        activeAlerts: distribution.ACTIVE,
        distribution,
        recent: s.assessments.slice(0, 6),
      } as T;
    }
    if (section === "audit" && method === "GET") {
      roles(user, "admin");
      return s.audit as T;
    }
    if (
      section === "contacts" ||
      (section === "content" && id === "articles")
    ) {
      roles(user, "nurse", "admin");
      const contacts = section === "contacts",
        recordId = contacts ? id : extra;
      if (method === "GET") return (contacts ? s.contacts : s.articles) as T;
      roles(user, "admin");
      const list: readonly { id: string; version: number }[] = contacts
          ? s.contacts
          : s.articles,
        old = recordId ? find(list, recordId) : undefined;
      if (old) version(old, body);
      if (method === "DELETE" && contacts && old) {
        s.contacts = s.contacts.filter((c) => c.id !== old.id);
        audit(s, user, "contact.deleted", old.id, now());
        return { ok: true } as T;
      }
      if (method !== "POST" && method !== "PATCH")
        fail("Operación no disponible.");
      const base = {
        id: old?.id ?? uid(),
        version: (old?.version ?? 0) + 1,
        updatedAt: now(),
      };
      if (contacts) {
        const item = { ...medicalContactSchema.parse(body), ...base };
        s.contacts = s.contacts.filter((c) => c.id !== item.id);
        s.contacts.push(item);
        audit(s, user, "contact.saved", item.id, now());
        return item as T;
      }
      const item = { ...articleSchema.parse(body), ...base };
      s.articles = s.articles.filter((c) => c.id !== item.id);
      s.articles.push(item);
      audit(s, user, "article.saved", item.id, now());
      return item as T;
    }
    if (section === "content") {
      roles(user, "nurse", "admin");
      if (id === "matrix" && method === "GET")
        return {
          title: "Tamizaje",
          source: "Guía de demostración",
          sheets: s.matrix.sheets,
        } as T;
      if (id === "policy") {
        if (method === "GET") return s.policy as T;
        roles(user, "admin");
        if (method === "PATCH") {
          const input = policySchema.parse(body);
          version(s.policy, input);
          s.policy = {
            ...s.policy,
            ...input,
            version: s.policy.version + 1,
            updatedAt: now(),
          };
          audit(s, user, "policy.updated", "policy", now());
          return s.policy as T;
        }
      }
    }
    if (section === "manage") {
      if (id === "videos" && method === "GET") {
        roles(user, "nurse", "admin");
        return s.videos as T;
      }
      roles(user, "admin");
      if (id === "matrix") {
        if (method === "GET") return s.matrix as T;
        if (method === "PATCH") {
          const input = rowSchema.parse(body);
          version(s.matrix, input);
          const sheet = s.matrix.sheets.find((x) => x.name === input.sheet);
          if (!sheet || sheet.name === "Bibliografia")
            fail("Sección inválida.");
          const start = sheet.name === "Inicio" ? 3 : 4;
          if (
            input.index !== undefined &&
            (input.index < start || input.index >= sheet.rows.length)
          )
            fail("Ficha inválida.");
          if (input.row) {
            const width = sheet.name === "Inicio" ? 2 : sheet.rows[3].length;
            if (
              input.row.length !== width ||
              !String(input.row[sheet.name === "Inicio" ? 0 : 2] ?? "").trim()
            )
              fail("Completa el título de la ficha.");
            if (input.index === undefined) sheet.rows.push(input.row);
            else sheet.rows[input.index] = input.row;
          } else {
            if (input.index === undefined) fail("Selecciona una ficha.");
            sheet.rows.splice(input.index, 1);
          }
          s.matrix.version++;
          audit(s, user, "guide.updated", input.sheet, now());
          return s.matrix as T;
        }
      }
      if (id === "videos") {
        const old = extra ? find(s.videos, extra) : undefined;
        if (old) version(old, body);
        if (method === "DELETE" && old) {
          s.videos = s.videos.filter((v) => v.id !== old.id);
          context.deleteVideo?.(old.id);
          audit(s, user, "video.deleted", old.id, now());
          return { ok: true } as T;
        }
        if (method === "POST" || method === "PATCH") {
          const input = videoSchema.parse(body),
            v = {
              ...input,
              id: old?.id ?? uid(),
              version: (old?.version ?? 0) + 1,
              available: old?.available ?? false,
              ...(old?.fileKey ? { fileKey: old.fileKey } : {}),
              updatedAt: now(),
            };
          s.videos = s.videos.filter((x) => x.id !== v.id);
          s.videos.push(v);
          audit(s, user, "video.saved", v.id, now());
          return v as T;
        }
      }
    }
    fail("Función no encontrada en la demo.", 404);
  } catch (e) {
    if (e instanceof z.ZodError)
      throw new ApiError(e.issues.map((i) => i.message).join(" "), 400);
    throw e;
  }
}
