import seed from "./fixtures/seed.json";
import evidence from "./fixtures/evidence.json";
import type {
  Patient,
  Assessment,
  Article,
  MedicalContact,
  ClinicalPolicy,
  AuditEntry,
} from "./contracts";
import type { VideoRecord } from "./contracts";
export type Matrix = {
  version: number;
  sheets: { name: string; rows: (string | number | null)[][] }[];
};
export interface ClinicalState {
  patients: Patient[];
  assessments: Assessment[];
  articles: Article[];
  contacts: MedicalContact[];
  policy: ClinicalPolicy;
  audit: AuditEntry[];
  matrix: Matrix;
  videos: VideoRecord[];
}
export function initialState(): ClinicalState {
  const steps = [0, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 5, 6, 5, 1];
  const { users: _legacyUsers, ...records } = seed;
  return {
    ...(structuredClone(records) as unknown as ClinicalState),
    audit: [],
    matrix: {
      version: 1,
      sheets: Object.entries(evidence).map(([name, rows]) => ({
        name,
        rows: structuredClone(rows),
      })),
    },
    videos: evidence["Videos demostrativos"]
      .slice(4)
      .map((r, i) => ({
        id: "demo-video-" + (i + 1),
        title: String(r[2]),
        step: steps[i],
        version: 1,
        available: false,
        updatedAt: "2026-01-01T00:00:00.000Z",
      })),
  };
}
