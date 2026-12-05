import { amount, fmt, panels } from '../copy'
import type { Facility, PrototypeData } from './model'
import { Panel, Stat } from './bits'
import { upgradeFacilityExpansionV4 } from '../services/gameV4'
import type { V4GameState } from './v4Types'
import type { CompanySelection } from './CompanyOverview'

/* 场地：从人事页搬到公司页。扩容 + 场地列表，操作和选中态都留在这里。 */
export function FacilityPanel({ data, state, busy, execute, selection, onSelect }: {
  data: PrototypeData
  state: V4GameState
  busy: boolean
  execute: (command: () => Promise<{ state: V4GameState }>) => Promise<boolean>
  selection: CompanySelection
  onSelect: (selection: CompanySelection) => void
}) {
  const { facilityExpansion } = data
  const selectedFacility: Facility | undefined = selection?.kind === 'facility' ? data.facilities.find((facility) => facility.id === selection.id) : undefined
  return <div className="proto-screen">
    <Panel eyebrow={panels.facilities.kicker} title={panels.facilities.title} marks={['confirmed']} note={panels.facilities.note}>
      <div className="facility-expansion">
        <dl className="proto-stats proto-stats-tight">
          <Stat label={panels.facilities.expansion.levelLabel} value={fmt(panels.facilities.expansion.level, { level: facilityExpansion.level, max: facilityExpansion.maxLevel })} />
          <Stat label={panels.facilities.expansion.capacityLabel} value={fmt(panels.facilities.expansion.capacity, { count: facilityExpansion.capacity })} />
          <Stat label={panels.facilities.expansion.maintenanceLabel} value={amount(facilityExpansion.maintenance)} />
          <Stat label={panels.facilities.expansion.costLabel} value={facilityExpansion.level === 0 ? panels.facilities.expansion.costPending : facilityExpansion.nextCost === null ? panels.facilities.expansion.maxNote : amount(facilityExpansion.nextCost)} />
        </dl>
        <div className="closing-actions">
          <button className="button secondary" disabled={busy || state.company.status !== 'running' || facilityExpansion.nextCost === null || state.finance.balance < facilityExpansion.nextCost} onClick={() => execute(() => upgradeFacilityExpansionV4(state))}>{panels.facilities.expansion.action}</button>
          <span>{facilityExpansion.level === 0 ? panels.facilities.expansion.firstWork : facilityExpansion.nextCost === null ? panels.facilities.expansion.maxed : state.finance.balance < facilityExpansion.nextCost ? panels.facilities.expansion.shortCash : panels.facilities.expansion.ready}</span>
        </div>
      </div>
      <div className="facility-grid">{data.facilities.map((facility) => <button type="button" key={facility.id} className={`facility-card facility-${facility.status}${selection?.kind === 'facility' && selection.id === facility.id ? ' is-selected' : ''}`} onClick={() => onSelect({ kind: 'facility', id: facility.id })} aria-pressed={selection?.kind === 'facility' && selection.id === facility.id} aria-label={`${panels.facilities.viewAction} ${facility.name}`}>
        <span className="facility-card-head"><strong>{facility.name}</strong><span>{facility.statusLabel}</span></span>
        <span>{facility.detail}</span>
        <small>{facility.lockedReason ?? panels.facilities.clickHint}</small>
      </button>)}</div>
      {selectedFacility && <div className="selection-detail" role="region" aria-label={`${selectedFacility.name} ${panels.facilities.detailKicker}`}>
        <div className="selection-detail-head"><div><p className="eyebrow">{panels.facilities.detailKicker}</p><h3>{selectedFacility.name}</h3></div><span className={`chip facility-${selectedFacility.status}`}>{selectedFacility.statusLabel}</span></div>
        <p>{selectedFacility.note}</p>
        {selectedFacility.lockedReason && <p className="disabled-reason">{selectedFacility.lockedReason}</p>}
      </div>}
    </Panel>
  </div>
}
