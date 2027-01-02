/**
 * 场景表现层顶层（#369）。
 *
 * 组合：场景背景 + 人物立绘层 + 可选对话层 + 简单转场。
 * 只消费游戏状态（员工名册、场景），不计算任何经营规则、不新增玩法交互入口。
 *
 * 办公室样板由此组件承载；工作室、会议室、市场后续复用同一机制，
 * 只需换背景配置和站位配置，不需要复制渲染逻辑。
 */
import { SceneBackground, type SceneBackgroundSpec } from './SceneBackground'
import { CharacterLayer, type CastMember, type SlotPlacement } from './CharacterLayer'
import { DialogueLayer, type DialogueControls, type DialogueLine } from './DialogueLayer'
import { SceneTransition } from './SceneTransition'
import type { Expression } from './portraits'
import type { Weather } from './weather'

export interface ScenePresentationConfig {
  readonly background: SceneBackgroundSpec
  readonly slots: readonly SlotPlacement[]
}

export function ScenePresentation({ config, members, sceneKey, expression = 'default', showCharacters = false, weather = 'day', dialogue = null, dialogueControls, onDialogueComplete }: {
  config: ScenePresentationConfig
  members: readonly CastMember[]
  sceneKey: string
  expression?: Expression
  /** 默认纯场景，人物只在说话时浮现于对话框旁；立绘映射与站位配置仍保留。 */
  showCharacters?: boolean
  /** 背景天气氛围，只影响背景层，不参与任何经营规则。 */
  weather?: Weather
  dialogue?: readonly DialogueLine[] | null
  dialogueControls?: DialogueControls
  onDialogueComplete?: () => void
}) {
  return (
    <div className="scene-presentation">
      <SceneTransition sceneKey={sceneKey}>
        <SceneBackground spec={config.background} weather={weather} />
        {showCharacters && <CharacterLayer members={members} slots={config.slots} expression={expression} />}
      </SceneTransition>
      {dialogue && dialogueControls && <DialogueLayer lines={dialogue} controls={dialogueControls} onComplete={onDialogueComplete} />}
    </div>
  )
}
