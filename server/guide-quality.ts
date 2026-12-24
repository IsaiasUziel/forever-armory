import type { Goal } from '../shared/types';

export interface GuideQuality {
  delivered: number;
  failed: number;
  actionsWritten: number;
  actionsDropped: number;
  stepsExpected: number;
  stepsSkipped: number;
  evidenceCorrected: number;
  trainersRemoved: number;
  sourcesRemoved: number;
  gapsRemoved: number;
}

export interface GuideQualityRecord {
  model: string;
  goal: Goal;
  maxLevel: boolean;
  counters: GuideQuality;
}

export type RecordGuideQuality = (record: GuideQualityRecord) => Promise<void>;

export const failedGuide = (): GuideQuality => ({
  delivered: 0,
  failed: 1,
  actionsWritten: 0,
  actionsDropped: 0,
  stepsExpected: 0,
  stepsSkipped: 0,
  evidenceCorrected: 0,
  trainersRemoved: 0,
  sourcesRemoved: 0,
  gapsRemoved: 0,
});
