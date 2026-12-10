import { useState } from 'react'
import type { AppState, Board, Card, Member } from '../types'
import type { Action } from '../store'
import { doneDate, formatDate, formatDateTime, uid } from '../store'
import { findMentions, mentionQuery } from '../notifications'
import { Undo2, Archive, CheckSquare, MessageSquare, Palette, Tag, Trash2, Users, X, AlignLeft, PinOff, CalendarDays, ChevronRight, Type } from 'lucide-react'
import { COVER_COLORS, labelStyle, softPreview } from '../theme'
import { Avatar, InlineEdit } from './common'
import { useEscapeToClose } from './useEscapeToClose'
import { ConfirmButton } from './controls'
import { useMembersContext } from '../projects'
import { isReadOnlyBoard, pinnedIn } from '../store'
import { GrabitAttachments } from './GrabitAttachments'
import { FileAttachments } from './FileAttachments'

interface Props {
  state: AppState
  board: Board
  card: Card
  dispatch: (a: Action) => void
  onClose: () => void
}

/** A comment with its @mentions highlighted. */
function MentionText({ text, members }: { text: string; members: Member[] }) {
  const names = members.map((m) => m.name).filter(Boolean).sort((a, b) => b.length - a.length)
  if (!names.length || !text.includes('@')) return <>{text}</>
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = text.split(new RegExp(`(@(?:${names.map(esc).join('|')}))`, 'g'))
  return <>{parts.map((p, i) => (i % 2 ? <span key={i} className="mention">{p}</span> : p))}</>
}

export function CardModal({ state, board, card, dispatch, onClose }: Props) {
  const update = (patch: Partial<Card>) => dispatch({ type: 'updateCard', cardId: card.id, patch })
  useEscapeToClose(onClose)
  const [desc, setDesc] = useState(card.description)
  const [newItem, setNewItem] = useState('')
  const [comment, setComment] = useState('')
  const [colorOpen, setColorOpen] = useState(false)
  // Custom fields stay folded away until needed, or open when one is already filled in.
  const [fieldsOpen, setFieldsOpen] = useState(() => Object.values(card.customFields).some((v) => v !== ''))
  const done = card.checklist.filter((i) => i.done).length
  // The project list a card was pulled up from, if it still exists in a board.
  const homeList =
    card.homeListId && state.lists[card.homeListId] && card.homeBoardId && state.boards[card.homeBoardId]?.listIds.includes(card.homeListId)
      ? state.lists[card.homeListId]
      : undefined
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])
  // Shared project cards are assigned to the project's members; own boards use the user's name tags.
  const members = useMembersContext()
  const boardMembers = members.forBoard(board)
  const query = mentionQuery(comment)
  const picks = query === null ? [] : boardMembers.filter((m) => m.name.toLowerCase().includes(query.toLowerCase())).slice(0, 6)
  const pick = (name: string) => setComment((c) => c.replace(/@[^\s@]*$/, '@' + name + ' '))
  const pickable = members.forBoard(board)
  // Name tags put on before the board was shared stay visible (and can be taken off) until replaced.
  const others = members.all.filter((m) => card.memberIds.includes(m.id) && !pickable.some((p) => p.id === m.id))
  const readOnly = isReadOnlyBoard(board)

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        {card.cover && <div className="modal-cover" style={{ background: softPreview(card.cover, 'card', state.theme.colorStrength) }} />}
        <div className="modal-topbar">
          <div className="modal-tools">
            <button
              className={'round-btn' + (colorOpen ? ' on' : '')}
              title="卡片顏色"
              aria-label="卡片顏色"
              onClick={() => setColorOpen((v) => !v)}
              style={card.cover ? { color: card.cover } : undefined}
            >
              <Palette size={16} />
            </button>
            {homeList && card.listId !== homeList.id && (
              <button
                className="round-btn"
                title={`移回「${homeList.title}」`}
                aria-label="移回原清單"
                onClick={() => dispatch({ type: 'moveCard', cardId: card.id, toListId: homeList.id, toIndex: Infinity })}
              >
                <Undo2 size={16} />
              </button>
            )}
            {pinnedIn(state, card.id) && (
              <button
                className="round-btn"
                title={`移回專案「${state.lists[card.listId]?.title ?? ''}」`}
                aria-label="移回專案"
                onClick={() => dispatch({ type: 'unpinCard', cardId: card.id })}
              >
                <PinOff size={16} />
              </button>
            )}
            <button className="round-btn" title="封存" aria-label="封存" onClick={() => update({ archived: true })}>
              <Archive size={16} />
            </button>
            <ConfirmButton
              className="round-btn danger"
              label="刪除卡片"
              confirmText="再按一次刪除"
              onConfirm={() => {
                dispatch({ type: 'deleteCard', cardId: card.id })
                onClose()
              }}
            >
              <Trash2 size={16} />
            </ConfirmButton>
            <button className="round-btn" title="關閉" aria-label="關閉" onClick={onClose}>
              <X size={17} />
            </button>
          </div>
          {colorOpen && (
            <div className="color-pop">
              <button
                className={'swatch none' + (card.cover ? '' : ' on')}
                title="無顏色"
                onClick={() => {
                  update({ cover: null })
                  setColorOpen(false)
                }}
              >
                <X size={12} />
              </button>
              {COVER_COLORS.map((c) => (
                <button
                  key={c}
                  className={'swatch' + (card.cover === c ? ' on' : '')}
                  style={{ background: softPreview(c, 'card', state.theme.colorStrength) }}
                  onClick={() => {
                    update({ cover: c })
                    setColorOpen(false)
                  }}
                />
              ))}
              <input type="color" title="自訂顏色" aria-label="自訂顏色" value={card.cover ?? '#579dff'} onChange={(e) => update({ cover: e.target.value })} />
            </div>
          )}
        </div>
        <div className="modal-head">
          <input type="checkbox" checked={card.completed} onChange={(e) => update({ completed: e.target.checked })} title="標記完成" />
          <InlineEdit className="modal-title" value={card.title} onSave={(title) => update({ title })} />
        </div>
        <div className="muted modal-where">
          在清單「
          <select
            value={card.listId}
            onChange={(e) => dispatch({ type: 'moveCard', cardId: card.id, toListId: e.target.value, toIndex: Infinity })}
          >
            {[state.focusBoardId, ...(board.id === state.focusBoardId ? [] : [board.id])].map((bid) => (
              <optgroup key={bid} label={bid === state.focusBoardId ? '雙層模式' : state.boards[bid].title}>
                {state.boards[bid].listIds.map((lid) => (
                  <option key={lid} value={lid}>
                    {state.lists[lid].title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          」中
        </div>
        {card.completed && (
          <div className="done-note">
            {doneDate(card).exact
              ? `✓ ${formatDate(doneDate(card).date)}完成，已移到清單底部的「已完成」`
              : '✓ 已完成（完成日沒有記錄，年度回顧會用到期日估計），已移到清單底部的「已完成」'}
          </div>
        )}

        <div className="modal-body">
          <div className="modal-main">
            <section>
              <h4>
                <Tag size={15} /> 標籤
              </h4>
              <div className="chips">
                {board.labels.map((l) => (
                  <button
                    key={l.id}
                    className={'label-toggle' + (card.labelIds.includes(l.id) ? ' on' : '')}
                    style={labelStyle(l.color)}
                    onClick={() => update({ labelIds: toggle(card.labelIds, l.id) })}
                  >
                    {l.name || ' '}
                  </button>
                ))}
              </div>
            </section>

            <section>
              <h4>
                <Users size={15} /> 成員
              </h4>
              <div className="chips">
                {[...pickable, ...others].map((m) => (
                  <button
                    key={m.id}
                    className={'member-toggle' + (card.memberIds.includes(m.id) ? ' on' : '')}
                    disabled={readOnly}
                    onClick={() => update({ memberIds: toggle(card.memberIds, m.id) })}
                  >
                    <Avatar member={m} size={22} /> {m.name}
                    {m.id === members.meFor(board) && board.projectId ? '（我）' : ''}
                  </button>
                ))}
                {board.projectId && pickable.length <= 1 && <span className="muted small">用看板上方的「成員」邀請同事後，就能指派給他們。</span>}
              </div>
            </section>

            <section>
              <h4>
                <CalendarDays size={15} /> 日期
              </h4>
              <div className="dates">
                <DateField label="開始" value={card.startDate} onChange={(startDate) => update({ startDate })} />
                <DateField label="到期" value={card.dueDate} onChange={(dueDate) => update({ dueDate })} />
              </div>
            </section>

            <section>
              <h4>
                <AlignLeft size={15} /> 描述
              </h4>
              <textarea
                rows={4}
                placeholder="新增更詳細的描述…"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                onBlur={() => desc !== card.description && update({ description: desc })}
              />
            </section>

            {board.customFields.length > 0 && (
              <section className={'fold' + (fieldsOpen ? ' open' : '')}>
                <button className="fold-head" onClick={() => setFieldsOpen((v) => !v)} aria-expanded={fieldsOpen}>
                  <ChevronRight size={15} className="fold-chevron" />
                  <Type size={15} /> 自訂欄位
                  {!fieldsOpen && <span className="muted small">{board.customFields.map((f) => f.name).join('、')}</span>}
                </button>
                {fieldsOpen && (
                <div className="custom-fields">
                  {board.customFields.map((f) => {
                    const v = card.customFields[f.id] ?? ''
                    const set = (val: string) => update({ customFields: { ...card.customFields, [f.id]: val } })
                    return (
                      <label key={f.id} className={f.type === 'checkbox' ? 'field-check' : undefined}>
                        {f.name}
                        {f.type === 'checkbox' ? (
                          <input type="checkbox" checked={v === '1'} onChange={(e) => set(e.target.checked ? '1' : '')} />
                        ) : f.type === 'select' ? (
                          <select value={v} onChange={(e) => set(e.target.value)}>
                            <option value="">—</option>
                            {f.options.map((o) => (
                              <option key={o}>{o}</option>
                            ))}
                          </select>
                        ) : (
                          <input type={f.type} value={v} onChange={(e) => set(e.target.value)} />
                        )}
                      </label>
                    )
                  })}
                </div>
                )}
              </section>
            )}

            <section>
              <h4>
                <CheckSquare size={15} /> 待辦清單{' '}
                {card.checklist.length > 0 && (
                  <span className="muted">
                    ({done}/{card.checklist.length})
                  </span>
                )}
              </h4>
              {card.checklist.length > 0 && (
                <div className="progress">
                  <div style={{ width: `${(done / card.checklist.length) * 100}%` }} />
                </div>
              )}
              {card.checklist.map((item) => (
                <div key={item.id} className="check-item">
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={() => update({ checklist: card.checklist.map((i) => (i.id === item.id ? { ...i, done: !i.done } : i)) })}
                  />
                  <span className={item.done ? 'strike' : ''}>{item.text}</span>
                  <button className="icon-btn" aria-label="刪除這一項" onClick={() => update({ checklist: card.checklist.filter((i) => i.id !== item.id) })}>
                    <X size={14} />
                  </button>
                </div>
              ))}
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!newItem.trim()) return
                  update({ checklist: [...card.checklist, { id: uid(), text: newItem.trim(), done: false }] })
                  setNewItem('')
                }}
              >
                <input placeholder="新增項目…" value={newItem} onChange={(e) => setNewItem(e.target.value)} />
                <button className="btn primary">新增</button>
              </form>
            </section>

            <FileAttachments card={card} projectId={board.projectId} readOnly={readOnly} update={update} />

            <GrabitAttachments card={card} readOnly={readOnly} me={members.meFor(board)} update={update} />

            <section>
              <h4>
                <MessageSquare size={15} /> 留言
              </h4>
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!comment.trim()) return
                  const mentions = findMentions(comment, boardMembers)
                  dispatch({ type: 'addComment', cardId: card.id, text: comment.trim(), memberId: members.meFor(board), mentions })
                  setComment('')
                }}
              >
                <div className="mention-box">
                  <input
                    placeholder="撰寫留言…輸入 @ 可以提到成員"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    onKeyDown={(e) => {
                      if (picks.length && (e.key === 'Tab' || (e.key === 'Enter' && query))) {
                        e.preventDefault()
                        pick(picks[0].name)
                      }
                    }}
                  />
                  {picks.length > 0 && (
                    <div className="mention-picker" role="listbox" aria-label="提到成員">
                      {picks.map((m) => (
                        <button type="button" key={m.id} role="option" aria-selected={false} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(m.name)}>
                          <Avatar member={m} size={20} /> {m.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button className="btn primary">送出</button>
              </form>
              {[...card.comments].reverse().map((c) => {
                const m = members.all.find((x) => x.id === c.memberId)
                return (
                  <div key={c.id} className="comment">
                    {m && <Avatar member={m} size={24} />}
                    <div>
                      <div className="muted small">
                        {m?.name} · {formatDateTime(c.createdAt)}
                      </div>
                      <div>
                        <MentionText text={c.text} members={boardMembers} />
                      </div>
                    </div>
                  </div>
                )
              })}
            </section>
          </div>

        </div>
      </div>
    </div>
  )
}

/** A labelled date box; shows 未設定 when empty (iOS leaves empty date inputs blank) and × to clear. */
function DateField({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <label className="date-field">
      <span className="date-label">{label}</span>
      <span className={'date-box' + (value ? '' : ' empty')}>
        <input type="date" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} />
        {!value && <span className="date-empty" aria-hidden="true">未設定</span>}
        {value && (
          <button
            type="button"
            className="date-clear icon-btn"
            aria-label={`清除${label}日`}
            onClick={(e) => {
              e.preventDefault()
              onChange(null)
            }}
          >
            <X size={14} />
          </button>
        )}
      </span>
    </label>
  )
}
