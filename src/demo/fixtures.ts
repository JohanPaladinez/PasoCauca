import { emptyAssessment, type AssessmentInput } from '@paso/contracts';
export function normalAssessment(
  patientId = 'e6a3dbd0-d120-4979-a88d-59ecf500b444',
): AssessmentInput {
  const data = emptyAssessment(patientId);
  data.clientRequestId = '7d207451-a027-48f8-9f71-d81a80c59f29';
  data.history = {
    previousUlcer: 'no',
    amputation: 'no',
    endStageRenalDisease: 'no',
    dailyInspection: 'yes',
    caregiverSupport: 'yes',
  };
  for (const side of ['left', 'right'] as const) {
    const f = data[side];
    for (const k of Object.keys(f))
      if (f[k as keyof typeof f] === 'not_assessed')
        (f as unknown as Record<string, unknown>)[k] = 'no';
    f.sensoryMethod = 'monofilament';
    f.sensorySites = ['hallux', 'metatarsal1', 'metatarsal5'].map((site) => ({
      site,
      correctResponses: 3,
    }));
    f.dorsalisPedisPulse = 'present';
    f.posteriorTibialPulse = 'present';
    f.vascularScreen = 'normal';
  }
  data.consent={accepted:true,photosAccepted:false,version:'datos-fotos-v1'};
  return data;
}
