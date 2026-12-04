// gunmodels.js — alle Schuss-Modelle, nach Waffengattung in eigenen Modulen.
// Jeder Builder bekommt eine THREE.Group und gibt die Mündungsposition [x, y, z] zurück.
export { buildAK47Model, buildM4A4Model, buildM4A1SModel, buildGalilModel } from './gunmodels/rifles.js';
export { buildAugModel, buildSg553Model, buildP90Model } from './gunmodels/bullpups.js';
export { buildDesertEagleModel, buildGlockModel, buildUspModel, buildP250Model, buildR8Model } from './gunmodels/pistols.js';
export { buildMp5Model, buildMac10Model, buildMp9Model } from './gunmodels/smgs.js';
export { buildAWPModel, buildSsg08Model, buildNovaModel, buildXm1014Model } from './gunmodels/heavy.js';
