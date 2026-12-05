/* 玩家可见名词的唯一出处：界面与数据层都从这里取词，组件不再各自维护标签表。
   口径是动画业界日常用语；引擎、契约、字段、原子、Mock 一类的实现术语不允许出现在这里。
   未知取值一律回落到 fallback，不能把内部枚举名直接甩给玩家读。 */

export type LabelMap = Record<string, string>

export const pick = (map: LabelMap, key: string | null | undefined, fallback = '—'): string =>
  key === null || key === undefined ? fallback : map[key] ?? fallback

/* 岗位与人才 */
export const roleNames: LabelMap = {
  director: '导演',
  scriptwriter: '系列构成',
  animation_director: '作画监督',
  key_animator: '原画',
  animator: '动画',
  production_manager: '制作进行',
  postproduction: '摄影',
}

export const employmentNames: LabelMap = { core: '正式社员', temporary: '临时帮手' }

// DEC-STAFF-010：玩家可见文案只描述体感，不夹带系数与实现术语。
export const talentNames: LabelMap = {
  burst_drain: '拼命三郎：这一周干得更多，但人更累',
  steady_floor: '稳扎稳打：状态再差也不会掉到谷底',
  mentor_boost: '带人：别人接手他的活更快上手',
  team_smooth: '团队润滑剂：交接更顺',
  fast_push: '快手：同样的活做得更快',
  deadline_calm: '临期稳定：越到最后越不出错',
  slow_polish: '慢工细磨：做得慢，但活更细',
  genre_specialist: '类型专精：拍对口题材特别出彩',
}

export const shortTalentNames: LabelMap = {
  burst_drain: '拼命三郎',
  steady_floor: '稳扎稳打',
  mentor_boost: '带人',
  team_smooth: '团队润滑剂',
  fast_push: '快手',
  deadline_calm: '临期稳定',
  slow_polish: '慢工细磨',
  genre_specialist: '类型专精',
}

/* 能力与制作环节 */
// DEC-STAFF-011 七维：企划/演出/原画/动画/摄影/声音/统筹。
export const abilityNames: LabelMap = {
  planning: '企划',
  direction: '演出',
  original_art: '原画',
  animation: '动画',
  photography: '摄影',
  sound: '声音',
  coordination: '统筹',
}

export const episodeStageNames: LabelMap = {
  content_design: '本话构成',
  storyboard_key_animation: '分镜与原画',
  animation: '动画与中割',
  art_visual: '美术与背景',
  photography_editing: '摄影与剪辑',
  sound_delivery: '音响与成片',
}

export const episodeStageShortNames: LabelMap = {
  content_design: '构成',
  storyboard_key_animation: '分镜原画',
  animation: '动画中割',
  art_visual: '美术背景',
  photography_editing: '摄影剪辑',
  sound_delivery: '音响成片',
}

/* 工作项：动画制作现场的实际叫法 */
export const workItemNames: LabelMap = {
  series_composition: '系列构成',
  character_design: '角色设定',
  art_setting: '美术设定',
  color_design: '色彩设计',
  music: '配乐',
  op_ed: 'OP/ED',
  script: '本话脚本',
  episode_direction_plan: '演出构想',
  storyboard: '分镜',
  layout: 'Layout 构图',
  key_animation: '原画',
  inbetween: '中割',
  animation: '动画制作',
  animation_check: '作画检查',
  background: '背景',
  coloring: '上色与色彩指定',
  art: '背景美术与上色',
  art_check: '美术检查',
  composite: '摄影合成',
  editing: '剪辑',
  dubbing: '配音收录',
  sound_mix: '音响调整',
  sound_control: '音响调整',
  delivery_master: '成片母版',
}

export const workStateNames: LabelMap = {
  blocked: '上游没到线，还动不了',
  ready: '可以开工',
  active: '在做，没到交付线',
  delivered: '过线了，还能再磨',
  completed: '已做完',
}

/* 阶段卡片里一行一条活，状态只留两个字；完整说法放在展开后的明细里。 */
export const workStateShortNames: LabelMap = {
  blocked: '卡住',
  ready: '可开工',
  active: '在做',
  delivered: '过线',
  completed: '做完',
}

export const episodeStatusNames: LabelMap = {
  not_started: '还没开工',
  producing: '制作中',
  min_delivered: '够交付线',
  delivered: '已交',
}

export const projectStatusNames: LabelMap = {
  producing: '制作中',
  ready_to_deliver: '可以交片',
  wrapping: '收尾结算中',
}

export const releaseStatusNames: LabelMap = {
  producing: '制作与发行准备中',
  ready_to_deliver: '可以走发行交付',
  wrapping: '收尾结算中',
}

export const outsourceTaskStatusNames: LabelMap = {
  active: '外注在制',
  delivered: '外注已交',
  at_risk: '外注排期吃紧',
}

/* 企划、发行与商务 */
export const sourceNames: LabelMap = {
  manga: '漫画改编',
  light_novel: '轻小说改编',
  game: '游戏改编',
  original: '原创',
  publisher: '出版方委托',
  studio: '社内企划',
  market: '市面企划',
}

export const scaleNames: LabelMap = { tv: 'TV 动画', ova: 'OVA', short: '短篇', movie: '剧场版' }

export const modeNames: LabelMap = { contract: '承制', committee: '制作委员会' }

export const channelNames: LabelMap = {
  bd: '光盘',
  bd_dvd: '光盘',
  publisher: '出版',
  publishing: '出版',
  toy: '玩具',
  music: '音乐',
  tv_broadcast: '电视台',
  tv: '电视台',
  domestic_streaming: '国内配信',
  streaming: '配信',
  overseas: '海外发行',
  merchandise: '周边',
}

export const offerOriginNames: LabelMap = {
  market: '市面企划',
  ip_incoming: '原作方找上门',
  self_original: '自建原创',
  staff_proposal: '员工递的企划',
  custom: '自建原创',
  studio: '员工递的企划',
}

export const genreNames: LabelMap = {
  sf: '科幻', drama: '剧情', family: '家庭', romance: '恋爱', comedy: '喜剧',
  fantasy: '奇幻', action: '动作', adventure: '冒险', mystery: '悬疑',
  slice_of_life: '日常', music: '音乐', sports: '运动', horror: '恐怖', historical: '历史',
  科幻: '科幻', 剧情: '剧情', 家庭: '家庭', 恋爱: '恋爱', 喜剧: '喜剧', 奇幻: '奇幻', 动作: '动作',
}

export const styleNames: LabelMap = {
  normal: '常规路子', standard: '常规路子', meme: '玩梗', ai: 'AI 辅助', 清爽: '清爽',
}

export const eventNames: LabelMap = {
  supplier_dunning: '外注催款',
}

export const heatNames: LabelMap = { cold: '没人聊', warm: '不温不火', hot: '正是热门' }

export const heatLevelNames: LabelMap = { low: '遇冷', medium: '平稳', high: '热门' }

/* 制作方针 */
export const effortNames: LabelMap = { conservative: '留余量', standard: '正常排期', focused: '集中赶工', low: '留余量', high: '集中赶工' }

export const priorityNames: LabelMap = { quality: '保质量', progress: '抢工期', schedule: '抢工期', cost: '省开销' }

export const outsourcePolicyNames: LabelMap = {
  off: '不指望外注',
  none: '不指望外注',
  gap: '缺人手才外注',
  gap_fill: '缺人手才外注',
  active: '能外注就外注',
  aggressive: '能外注就外注',
}

export const rushNames: LabelMap = { off: '不排加班', conditional: '赶工时排加班' }

export const outsourceModeNames: LabelMap = { normal: '正常档期', emergency: '加急插单' }

/* 账目 */
export const ledgerNames: LabelMap = {
  contract: '委托款',
  investment: '委员会投资',
  commercial: '发行分成',
  salary: '社员周薪',
  operations: '日常开销',
  production: '制作开销',
  temporary: '临时人手',
  outsourcing: '外注费',
  overtime: '加班费',
  polish: '打磨投入',
  event: '现场支出',
  extension: '延期追加',
  penalty: '违约扣款',
  development: '前期开发',
  distribution: '发行成本',
}

/* 账目原语：对外只说人话，内部类别名不直接进界面 */
export const cashCategoryNames: LabelMap = {
  contract_received: '委托款到账',
  contract_refund: '委托款退还',
  commercial_share_received: '发行分成入账',
  success_reward_received: '成绩奖金',
  investment_paid: '委员会出资',
  salary: '社员周薪',
  operations: '日常开销',
  production: '制作开销',
  temporary: '临时人手',
  outsourcing: '外注费',
  events: '现场支出',
  extension: '延期追加',
  penalty: '违约扣款',
  development: '前期开发',
  distribution: '发行成本',
  scout: '猎头与招募',
  signing_fee: '签约金',
  deposit_paid: '企划定金',
  deposit_applied: '定金抵扣',
  tv_service: '购买放送时段',
}

/* 经营周与公司状态 */
export const weekStateNames: LabelMap = {
  normal: '经营正常',
  event_pending: '现场有事要定',
  settlement_rejected: '这一周没成立',
  closing: '收尾清算中',
}

export const companyStatusNames: LabelMap = { running: '营业中', closing: '收尾清算中', ended: '已停业' }

export const workProgressStatusNames: LabelMap = {
  producing: '在制',
  delivering: '等结清',
  delivered: '已交付',
  aborted: '已砍掉',
}

export const endReasonNames: LabelMap = {
  voluntary: '主动关社',
  time_limit: '十年期满',
  bankrupt: '资金链断了',
  deadline: '踩着截止交付',
  aborted: '中途砍掉',
}

export const deliveryOutcomeNames: LabelMap = {
  completed: '正常完工',
  delivered: '正常完工',
  forced: '强制交付',
  deadline: '强制交付',
  aborted: '主动砍掉',
}

export const decisionKindNames: LabelMap = {
  reassign: '要调人',
  new_outsource: '要新增外注',
  new_commitment: '要新花钱',
  delivery: '要交片',
  other: '别的事要定',
}

/* 现场异常的影响口径 */
export const eventEffectNames: LabelMap = {
  morale: '干劲',
  fatigue: '体力消耗',
  quality: '质量',
  work_done: '进度',
  funds: '现金',
  relationship: '合作关系',
  reputation: '业界声望',
}

export const eventOptionKindNames: LabelMap = {
  accept: '正面回应',
  decline: '婉拒',
  abandon: '暂不处理',
  overtime: '追加投入',
}

export const eventScopeNames: LabelMap = {
  instant: '当场',
  stage: '某个环节',
  project: '整部片',
}

export const partnerStatusNames: LabelMap = { known: '还在来往', unavailable: '暂时联系不上' }

/* 面板角标：保留「这条口径有没有定下来」的信息，但换成玩家能懂的说法 */
export const markNames: LabelMap = {
  confirmed: '按此执行',
  proposal: '方案待定',
  pending: '数值待调',
  sample: '试玩样本',
}

export const markLegendNote: LabelMap = {
  confirmed: '已经写进规则的口径',
  proposal: '方向定了、细节还没定',
  pending: '数值还在试玩期调整',
  sample: '只做展示，不代表能操作',
}

export const riskNames: LabelMap = { low: '风险不大', medium: '有风险', high: '风险很大' }

/* 声望档位与终局评价 */
export const reputationTierNames: LabelMap = {
  '0': '名声没打开的小作坊',
  '1': '刚起步的工作室',
  '2': '圈内开始留意',
  '3': '站住脚的厂子',
  '4': '叫得出名字的厂牌',
  '5': '一线大厂',
  '6': '行业巨头',
  '7': '国民级殿堂',
}

export const companyEndingNames: LabelMap = {
  S: '留下名字的一代名作工厂',
  A: '业界公认的实力厂牌',
  B: '勉强站稳的小厂',
  C: '勉强撑住的小作坊',
  D: '半路散场',
}

export const evaluationLabels: LabelMap = {
  masterpiece: '做出了公认的口碑作',
  quality_portfolio: '片单质量稳定在线',
  commercial_success: '发行回款远超起步投入',
  sustainable_profit: '片子自己能赚得回来',
  industry_influence: '业界已经认这块招牌',
  team_growth: '队伍还在成长',
  productive_company: '片量稳定，没断过档',
  bankruptcy: '资金链断裂，公司散场',
  cash_burn: '一直在贴钱',
  unfinished_works: '有片子没收住尾',
  no_deliveries: '一部成片都没留下',
  project_losses: '片子累计在亏钱',
}

export const committeeStatusNames: LabelMap = {
  active: '还在分成',
  closed: '已经结清',
  formed: '刚组局',
}

export const evalModelStatusNames: LabelMap = {
  candidate: '试评稿，还会调整',
  frozen: '已定稿',
  draft: '草稿',
}
