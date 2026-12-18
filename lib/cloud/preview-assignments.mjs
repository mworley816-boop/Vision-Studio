import {requireStudioOwner} from './owner-access.mjs';
import {assertOwnerId, saveStoryboard} from './studio-cloud.mjs';
const field = 'previewSceneAssignments';
function sceneIds(storyboard) {
  const scenes = storyboard?.scenes;
  if (!Array.isArray(scenes) || !scenes.length || scenes.length > 100 ||
      scenes.some(s => !s || typeof s.id !== 'string' || !s.id || s.id.length > 200) ||
      new Set(scenes.map(s => s.id)).size !== scenes.length) throw new Error('Invalid preview storyboard scene IDs');
  return scenes.map(s => s.id);
}
// null means no cloud record; {} means cleared, stale or invalid.
export function restoreCloudPreviewAssignments(storyboard, revision, assets) {
  if (!storyboard || !Object.hasOwn(storyboard, field)) return null;
  const record = storyboard[field];
  if (!record || record.revision !== revision || !record.assignments || typeof record.assignments !== 'object' || Array.isArray(record.assignments)) return {};
  try {
    const ids = sceneIds(storyboard);
    const allowed = new Set(assets.filter(a => ['video/mp4','video/webm'].includes(a.media_type)).map(a => a.id));
    return Object.fromEntries(ids.filter(id => Object.hasOwn(record.assignments,id) && allowed.has(record.assignments[id])).map(id => [id,record.assignments[id]]));
  } catch { return {}; }
}
// Preview-only data uses the same owner and revision gate as the storyboard.
export async function saveCloudPreviewAssignments(client, {projectId, productionId, revision, assignments}) {
  const owner = await requireStudioOwner(client);
  assertOwnerId(projectId); assertOwnerId(productionId);
  if (!Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER) throw new Error('Invalid storyboard revision');
  const {data:row,error} = await client.from('studio_productions').select('storyboard,revision').eq('id',productionId).eq('project_id',projectId).eq('owner_id',owner).maybeSingle();
  if (error || !row) throw new Error('Saved storyboard unavailable');
  if (row.revision !== revision) throw new Error('Storyboard changed elsewhere. Reopen the production before saving.');
  let record = null;
  if (assignments !== null) {
    const ids = sceneIds(row.storyboard);
    if (!assignments || typeof assignments !== 'object' || Array.isArray(assignments) ||
        ids.some(id => !Object.hasOwn(assignments,id) || typeof assignments[id] !== 'string' || !assignments[id])) throw new Error('Assign every saved scene before saving');
    const assetIds = [...new Set(ids.map(id => assertOwnerId(assignments[id])))];
    const media = await client.from('studio_assets').select('id').eq('owner_id',owner).eq('project_id',projectId).eq('production_id',productionId).in('media_type',['video/mp4','video/webm']).in('id',assetIds);
    if (media.error || !Array.isArray(media.data) || assetIds.some(id => !media.data.some(a => a.id === id))) throw new Error('One or more assigned videos are unavailable in this production');
    record = {revision:revision+1, assignments:Object.fromEntries(ids.map(id => [id,assignments[id]]))};
  }
  return saveStoryboard(client,{projectId,productionId,revision,storyboard:{...row.storyboard,[field]:record}});
}
