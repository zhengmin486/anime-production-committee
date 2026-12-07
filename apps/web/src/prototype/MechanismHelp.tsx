import { shell } from '../copy'

/* #263 审查第 4 项：机制说明拆两层——平时只给一句话，想深挖的人自己展开。 */
/* 放在设置里而不是教程里：自主经营不弹引导，但仍需要一个「按主题查看」的入口。 */
export function MechanismHelp() {
  return <div className="help-list">
    {shell.help.items.map((item) => <details className="help-item" key={item.title}>
      <summary>
        <strong>{item.title}</strong>
        <span>{item.brief}</span>
      </summary>
      <p>{item.detail}</p>
    </details>)}
  </div>
}
