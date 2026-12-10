import { useState } from 'react'
import { Plus, Trash2, X, Zap } from 'lucide-react'
import type { AppState, Board } from '../types'
import type { Action } from '../store'
import { uid } from '../store'
import type { Rule, RuleAction, RuleTrigger } from '../automation'
import { describeAction, describeTrigger } from '../automation'
import { useMembersContext } from '../projects'
import { Toggle } from './controls'

type TriggerKind = RuleTrigger['kind']
type ActionKind = RuleAction['kind']

const TRIGGERS: { kind: TriggerKind; name: string }[] = [
  { kind: 'movedTo', name: '卡片移到某個清單' },
  { kind: 'added', name: '在某個清單新增卡片' },
  { kind: 'completed', name: '卡片標記完成' },
  { kind: 'labelAdded', name: '卡片加上某個標籤' },
  { kind: 'checklistDone', name: '待辦清單全部勾完' },
]

const ACTIONS: { kind: ActionKind; name: string }[] = [
  { kind: 'complete', name: '標記完成' },
  { kind: 'uncomplete', name: '改回未完成' },
  { kind: 'moveTo', name: '移到清單' },
  { kind: 'addLabel', name: '加上標籤' },
  { kind: 'removeLabel', name: '拿掉標籤' },
  { kind: 'assign', name: '指派給' },
  { kind: 'unassignAll', name: '移除所有成員' },
  { kind: 'setDue', name: '設定到期日' },
  { kind: 'clearDue', name: '清除到期日' },
  { kind: 'archive', name: '封存' },
]

/** Editable draft of a rule: every parameter kept, so switching kinds back and forth doesn't lose a choice. */
interface Draft {
  kind: string
  listId: string
  labelId: string
  memberId: string
  days: number
  position: 'top' | 'bottom'
}

function toTrigger(d: Draft): RuleTrigger | null {
  switch (d.kind as TriggerKind) {
    case 'movedTo':
    case 'added':
      return d.listId ? { kind: d.kind as 'movedTo' | 'added', listId: d.listId } : null
    case 'labelAdded':
      return d.labelId ? { kind: 'labelAdded', labelId: d.labelId } : null
    case 'completed':
    case 'checklistDone':
      return { kind: d.kind as 'completed' | 'checklistDone' }
  }
  return null
}

function toAction(d: Draft): RuleAction | null {
  switch (d.kind as ActionKind) {
    case 'moveTo':
      return d.listId ? { kind: 'moveTo', listId: d.listId, position: d.position } : null
    case 'addLabel':
    case 'removeLabel':
      return d.labelId ? { kind: d.kind as 'addLabel' | 'removeLabel', labelId: d.labelId } : null
    case 'assign':
      return d.memberId ? { kind: 'assign', memberId: d.memberId } : null
    case 'setDue':
      return { kind: 'setDue', days: Math.max(0, Math.round(d.days)) }
    case 'complete':
    case 'uncomplete':
    case 'unassignAll':
    case 'clearDue':
    case 'archive':
      return { kind: d.kind as 'complete' }
  }
  return null
}

/** Board settings section: "when … then …" rules for this board. */
export function RulesEditor({ state, board, dispatch, readOnly }: { state: AppState; board: Board; dispatch: (a: Action) => void; readOnly?: boolean }) {
  const members = useMembersContext().forBoard(board)
  const lists = board.listIds.map((id) => state.lists[id]).filter(Boolean)
  const rules = board.rules ?? []
  const blank = (kind: string): Draft => ({ kind, listId: lists[0]?.id ?? '', labelId: board.labels[0]?.id ?? '', memberId: members[0]?.id ?? '', days: 1, position: 'bottom' })
  const [adding, setAdding] = useState(false)
  const [trigger, setTrigger] = useState<Draft>(() => blank('movedTo'))
  const [actions, setActions] = useState<Draft[]>(() => [blank('complete')])

  const save = (next: Rule[]) => dispatch({ type: 'setRules', boardId: board.id, rules: next })
  const t = toTrigger(trigger)
  const acts = actions.map(toAction)
  const valid = !!t && acts.length > 0 && acts.every(Boolean)

  const listSelect = (d: Draft, set: (d: Draft) => void) => (
    <select value={d.listId} onChange={(e) => set({ ...d, listId: e.target.value })} aria-label="清單">
      {lists.length === 0 && <option value="">（這個看板還沒有清單）</option>}
      {lists.map((l) => (
        <option key={l.id} value={l.id}>
          {l.title}
        </option>
      ))}
    </select>
  )
  const labelSelect = (d: Draft, set: (d: Draft) => void) => (
    <select value={d.labelId} onChange={(e) => set({ ...d, labelId: e.target.value })} aria-label="標籤">
      {board.labels.length === 0 && <option value="">（先在上面新增標籤）</option>}
      {board.labels.map((l) => (
        <option key={l.id} value={l.id}>
          {l.name || '（沒有名稱）'}
        </option>
      ))}
    </select>
  )

  return (
    <section>
      <h4>
        <Zap size={15} /> 自動化規則
      </h4>
      {rules.length === 0 && <p className="muted small">還沒有規則。例如：卡片移到「完成」時，自動標記完成。</p>}
      {rules.map((r) => (
        <div key={r.id} className={'rule-row' + (r.enabled ? '' : ' off')}>
          <div className="rule-text">
            <span className="rule-when">當{describeTrigger(r.trigger, board, state.lists)}</span>
            <span className="rule-then">→ {r.actions.map((a) => describeAction(a, board, state.lists, members)).join('、')}</span>
          </div>
          {!readOnly && (
            <>
              <Toggle label="" checked={r.enabled} onChange={(enabled) => save(rules.map((x) => (x.id === r.id ? { ...x, enabled } : x)))} />
              <button className="icon-btn" aria-label="刪除規則" onClick={() => save(rules.filter((x) => x.id !== r.id))}>
                <Trash2 size={15} />
              </button>
            </>
          )}
        </div>
      ))}

      {!readOnly && !adding && (
        <button className="btn" onClick={() => setAdding(true)}>
          <Plus size={14} /> 新增規則
        </button>
      )}

      {!readOnly && adding && (
        <form
          className="rule-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (!t || !valid) return
            save([...rules, { id: uid(), enabled: true, trigger: t, actions: acts as RuleAction[] }])
            setAdding(false)
            setTrigger(blank('movedTo'))
            setActions([blank('complete')])
          }}
        >
          <div className="rule-step">
            <span className="rule-label">當</span>
            <select value={trigger.kind} onChange={(e) => setTrigger({ ...trigger, kind: e.target.value })} aria-label="觸發條件">
              {TRIGGERS.map((x) => (
                <option key={x.kind} value={x.kind}>
                  {x.name}
                </option>
              ))}
            </select>
            {(trigger.kind === 'movedTo' || trigger.kind === 'added') && listSelect(trigger, setTrigger)}
            {trigger.kind === 'labelAdded' && labelSelect(trigger, setTrigger)}
          </div>
          {actions.map((d, i) => {
            const set = (n: Draft) => setActions(actions.map((x, j) => (j === i ? n : x)))
            return (
              <div key={i} className="rule-step">
                <span className="rule-label">{i === 0 ? '就' : '再'}</span>
                <select value={d.kind} onChange={(e) => set({ ...d, kind: e.target.value })} aria-label="動作">
                  {ACTIONS.map((x) => (
                    <option key={x.kind} value={x.kind}>
                      {x.name}
                    </option>
                  ))}
                </select>
                {d.kind === 'moveTo' && (
                  <>
                    {listSelect(d, set)}
                    <select value={d.position} onChange={(e) => set({ ...d, position: e.target.value as Draft['position'] })} aria-label="位置">
                      <option value="bottom">最下面</option>
                      <option value="top">最上面</option>
                    </select>
                  </>
                )}
                {(d.kind === 'addLabel' || d.kind === 'removeLabel') && labelSelect(d, set)}
                {d.kind === 'assign' && (
                  <select value={d.memberId} onChange={(e) => set({ ...d, memberId: e.target.value })} aria-label="成員">
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                )}
                {d.kind === 'setDue' && (
                  <span className="rule-days">
                    <input type="number" min={0} max={365} value={d.days} onChange={(e) => set({ ...d, days: Number(e.target.value) })} aria-label="天數" /> 天後
                  </span>
                )}
                {actions.length > 1 && (
                  <button type="button" className="icon-btn" aria-label="移除這個動作" onClick={() => setActions(actions.filter((_, j) => j !== i))}>
                    <X size={14} />
                  </button>
                )}
              </div>
            )
          })}
          <div className="row wrap">
            <button type="button" className="btn small" onClick={() => setActions([...actions, blank('addLabel')])}>
              <Plus size={13} /> 再加一個動作
            </button>
            <span className="spacer" />
            <button type="button" className="btn small" onClick={() => setAdding(false)}>
              取消
            </button>
            <button className="btn small primary" disabled={!valid}>
              儲存規則
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
