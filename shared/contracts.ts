import { z } from 'zod';

export const roles = ['nurse', 'specialist', 'admin'] as const;
export const publicRegistrationRoles = ['nurse', 'specialist'] as const;
export type Role = (typeof roles)[number];
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}
export interface Profile extends User {
  username: string;
}
export interface TeamMember {
  id: string;
  name: string;
  username: string;
  role: Role;
  revocable?: boolean;
}
export interface Workspace {
  id: string;
  name: string;
}
export interface WorkspaceDirectory {
  homeWorkspaceId: string;
  workspaces: Workspace[];
}
export interface VideoRecord {
  id: string;
  title: string;
  step: number;
  version: number;
  available: boolean;
  updatedAt: string;
  fileKey?: string;
}
export const roleLabels: Record<Role, string> = {
  nurse: 'Enfermería',
  specialist: 'Médico especialista',
  admin: 'Administración',
};
export function normalizeUsername(value: string): string {
  return value.trim().normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/\s+/g, '.');
}
export const usernameSchema = z.string().transform(normalizeUsername).pipe(z.string().regex(
  /^[a-z0-9][a-z0-9._-]{2,31}$/,
  'Usa de 3 a 32 caracteres y empieza con una letra o número. Ejemplo: ana.perez',
));
export const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(160),
  password: z.string().min(1).max(128),
}).strict();
export const registrationSchema = z.object({
  name: z.string().trim().min(3, 'Escribe tu nombre completo.').max(120),
  username: usernameSchema,
  email: z.string().trim().toLowerCase().email('Escribe un correo válido.').max(160),
  password: z.string().min(12, 'Usa al menos 12 caracteres en la contraseña.').max(128),
  mode: z.enum([...publicRegistrationRoles, 'invite']),
  invitation: z.string().trim().max(64).optional().transform((code) => code || undefined),
}).strict().superRefine(({ mode, invitation }, ctx) => {
  const error = (message: string) => ctx.addIssue({ code: 'custom', path: ['invitation'], message });
  if (mode === 'invite' && !invitation) error('Escribe el código de invitación.');
  if (invitation && invitation.length < 10) error('Revisa el código de invitación.');
});
export type Registration = z.infer<typeof registrationSchema>;
export const patientSchema = z
  .object({
    name: z.string().trim().min(3).max(120),
    document: z.string().trim().min(3).max(30),
    birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    municipality: z.string().trim().min(2).max(80),
    diabetesType: z.enum(['type1', 'type2', 'other']),
    diabetesYears: z.number().int().min(0).max(100),
  })
  .strict();
export type PatientInput = z.infer<typeof patientSchema>;
export interface Patient extends PatientInput {
  id: string;
  createdAt: string;
  version: number;
}

export const findingSchema = z.enum(['yes', 'no', 'unknown', 'not_assessed', 'unavailable']);
export type Finding = z.infer<typeof findingSchema>;
export const findingLabels: Record<Finding, string> = {
  yes: 'Sí',
  no: 'No',
  unknown: 'No sabe',
  not_assessed: 'No evaluado',
  unavailable: 'No disponible',
};
const finding = () => findingSchema.default('not_assessed');
export const footSchema = z
  .object({
    activeUlcer: finding(),
    infection: finding(),
    gangrene: finding(),
    suspectedCharcot: finding(),
    severeIschemia: finding(),
    drySkin: finding(),
    callus: finding(),
    fissures: finding(),
    nailChanges: finding(),
    preulcerativeLesion: finding(),
    sensoryMethod: z.enum(['monofilament', 'ipswich', 'not_assessed']),
    sensorySites: z
      .array(
        z
          .object({
            site: z.string().min(1).max(60),
            correctResponses: z.number().int().min(0).max(3),
          })
          .strict(),
      )
      .max(6),
    pad: finding(),
    vascularScreen: z.enum(['normal', 'abnormal', 'incomplete']),
    dorsalisPedisPulse: z.enum(['present', 'absent', 'not_assessed']),
    posteriorTibialPulse: z.enum(['present', 'absent', 'not_assessed']),
    claudication: finding(),
    restPain: finding(),
    colorChange: finding(),
    coldFoot: finding(),
    deformity: finding(),
    limitedMobility: finding(),
    gaitAlteration: finding(),
    footwearProblem: finding(),
    notes: z.string().trim().max(2000).default(''),
  })
  .strict();
export type Foot = z.infer<typeof footSchema>;
export const CONSENT_VERSION = 'datos-fotos-v1';
export const CONSENT_TEXT = 'El paciente autoriza el registro y uso de sus datos personales y de salud para esta valoración, su seguimiento y revisión por el equipo asistencial autorizado.';
export const PHOTO_CONSENT_TEXT = 'El paciente autoriza adjuntar fotografías de sus pies a esta valoración y su consulta por el profesional que la revisará.';
export const photoSchema = z.object({
  id: z.string().uuid(), side: z.enum(['left', 'right', 'both']),
  caption: z.string().trim().max(200),
  dataUrl: z.string().max(850000).regex(/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/),
}).strict();
export type AssessmentPhoto = z.infer<typeof photoSchema>;
export const consentSchema = z.object({ accepted: z.literal(true), photosAccepted: z.boolean(), version: z.literal(CONSENT_VERSION) }).strict();
export const assessmentSchema = z
  .object({
    patientId: z.string().uuid(),
    clientRequestId: z.string().uuid(),
    history: z
      .object({
        previousUlcer: finding(),
        amputation: finding(),
        endStageRenalDisease: finding(),
        dailyInspection: finding(),
        caregiverSupport: finding(),
      })
      .strict(),
    left: footSchema,
    right: footSchema,
    notes: z.string().trim().max(3000).default(''),
    photos: z.array(photoSchema).max(4).optional(),
    consent: consentSchema.optional(),
  })
  .strict();
export type AssessmentInput = z.infer<typeof assessmentSchema>;
export type RiskCategory = 'R0' | 'R1' | 'R2' | 'R3' | 'ACTIVE' | 'INCOMPLETE';
export interface RiskResult {
  category: RiskCategory;
  label: string;
  priority: 'routine' | 'reinforced' | 'priority' | 'urgent' | 'incomplete';
  reasons: string[];
  missing: string[];
  recommendations: string[];
  followUp: string;
  algorithmVersion: string;
  source: string;
  provisional: boolean;
  sensation: { left: Finding; right: Finding };
}
export interface ClinicalReview {
  id: string;
  userId: string;
  userName: string;
  decision: 'agree' | 'refer' | 'disagree';
  observations: string;
  createdAt: string;
}
export interface Assessment extends AssessmentInput {
  id: string;
  createdAt: string;
  authorId: string;
  authorName: string;
  result: RiskResult;
  reviews: ClinicalReview[];
  policyVersion: number;
  consentReceipt?: { recordedAt: string; recordedBy: string; text: string; photoText?: string };
}
export const reviewSchema = z
  .object({
    decision: z.enum(['agree', 'refer', 'disagree']),
    observations: z.string().trim().min(8).max(3000),
  })
  .strict();
export type ReviewInput = z.infer<typeof reviewSchema>;
export interface EvidenceRecord {
  id: string;
  category: string;
  title: string;
  instruction: string;
  interpretation: string;
  action: string;
  priority: string;
  source: string;
  url: string;
}
export const articleSchema = z
  .object({
    title: z.string().trim().min(5).max(180),
    category: z.string().trim().min(2).max(80),
    body: z.string().trim().min(10).max(6000),
    sourceUrl: z.string().url().startsWith('https://'),
    version: z.number().int().positive().optional(),
  })
  .strict();
export interface Article extends z.infer<typeof articleSchema> {
  id: string;
  version: number;
  updatedAt: string;
}
export const medicalContactSchema = z
  .object({
    name: z.string().trim().min(3).max(120),
    specialty: z.string().trim().min(2).max(120),
    institution: z.string().trim().min(2).max(160),
    city: z.string().trim().min(2).max(80),
    department: z.string().trim().min(2).max(80),
    address: z.string().trim().min(3).max(240),
    phone: z
      .string()
      .trim()
      .max(40)
      .regex(/^\+?[\d\s().-]+$/)
      .refine((value) => (value.match(/\d/g) ?? []).length >= 7, 'Teléfono inválido.'),
    sourceUrl: z
      .union([z.literal(''), z.string().trim().max(2000).url().startsWith('https://')])
      .default(''),
    version: z.number().int().positive().optional(),
  })
  .strict();
export type MedicalContactInput = z.infer<typeof medicalContactSchema>;
export interface MedicalContact extends MedicalContactInput {
  id: string;
  version: number;
  updatedAt: string;
}
export const policySchema = z
  .object({
    version: z.number().int().positive(),
    rationale: z.string().trim().min(10).max(1000),
    followUp: z
      .object({
        R0: z.string().min(3).max(200),
        R1: z.string().min(3).max(200),
        R2: z.string().min(3).max(200),
        R3: z.string().min(3).max(200),
      })
      .strict(),
    referralRoute: z.string().trim().min(10).max(1000),
  })
  .strict();
export type ClinicalPolicy = z.infer<typeof policySchema> & {
  updatedAt: string;
  algorithmVersion: string;
};
export interface AuditEntry {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  entityId: string;
  createdAt: string;
  details: string;
}
export interface Dashboard {
  patients: number;
  assessments: number;
  pendingReviews: number;
  activeAlerts: number;
  distribution: Record<RiskCategory, number>;
  recent: Assessment[];
}

export function emptyFoot(): Foot {
  return footSchema.parse({
    sensoryMethod: 'not_assessed',
    sensorySites: [],
    vascularScreen: 'incomplete',
    dorsalisPedisPulse: 'not_assessed',
    posteriorTibialPulse: 'not_assessed',
  });
}
export function emptyAssessment(patientId = ''): AssessmentInput {
  return {
    patientId,
    clientRequestId: '',
    history: {
      previousUlcer: 'not_assessed',
      amputation: 'not_assessed',
      endStageRenalDisease: 'not_assessed',
      dailyInspection: 'not_assessed',
      caregiverSupport: 'not_assessed',
    },
    left: emptyFoot(),
    right: emptyFoot(),
    notes: '',
  };
}
