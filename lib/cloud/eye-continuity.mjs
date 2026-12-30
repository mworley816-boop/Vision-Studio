// Scope the direction to the cast of this shot, including ensemble scenes.
export function eyeContinuity(actors){
 return actors.filter(c=>typeof c.name==='string'&&/\blavender eyes\b/i.test(c.description||''))
 .map(c=>c.name+' always has clearly visible light lavender irises around dark pupils with white catchlights whenever her eyes are open, including after blinks and in warm light.').join(' ');
}
