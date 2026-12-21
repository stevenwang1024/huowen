/* 《残冬之剑》完整三幕 + 外传剧本总入口
 * 支持静态对话数组与基于 flags / supportRank 的动态剧本生成函数
 */
import { STORY_ACT1 } from './story/act1.js';
import { STORY_ACT2 } from './story/act2.js';
import { STORY_ACT3 } from './story/act3.js';
import { STORY_PARALOGUES } from './story/paralogues.js';
import { buildEpilogueCards } from './story/epilogue.js';

export const STORY = {
  ...STORY_ACT1,
  ...STORY_ACT2,
  ...STORY_ACT3,
  ...STORY_PARALOGUES,
};

export { buildEpilogueCards };
