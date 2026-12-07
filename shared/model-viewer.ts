// The model catalog only has the eight original races. Forever's own races
// (High Order and Windshaper Skyborne, 95 and 96) map onto unrelated creature
// models there, so they keep Blizzard's picture instead of a 3D view.
const VIEWER_RACES = new Set([1, 2, 3, 4, 5, 6, 7, 8]);

export const hasViewerModel = (raceId: number) => VIEWER_RACES.has(raceId);
