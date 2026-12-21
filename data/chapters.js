/* 《残冬之剑》完整 16 关战役合集：13 关主线（序章 + 第 1–12 章）+ 3 关大地图外传
 * 每关均为独立大地图（20×14 渐进至 24×18），自带联防小队 groupId、次要目标、说得与 Boss 机制。
 */
import { ACT1_CHAPTERS } from './chapters/act1.js';
import { ACT2_CHAPTERS } from './chapters/act2.js';
import { ACT3_CHAPTERS } from './chapters/act3.js';
import { PARALOGUES } from './chapters/paralogues.js';

export const CHS = [...ACT1_CHAPTERS, ...ACT2_CHAPTERS, ...ACT3_CHAPTERS];
export { PARALOGUES };
