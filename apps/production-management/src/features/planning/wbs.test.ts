import { describe, expect, it } from 'vitest'
import type { PlanNode } from '@/types/domain'
import {
  deleteSubtree,
  duplicateSubtree,
  flattenWbs,
  indentNode,
  moveNode,
  outdentNode,
  wbsContext,
} from './wbs'

function node(id: string, parentId: string | null, order: number, name = id, extra: Partial<PlanNode> = {}): PlanNode {
  return {
    id, planVersionId: 'p1', parentId, order, name,
    disciplineId: null, ownerId: null, scope: '', startDate: '2026-11-01', endDate: '2026-11-05',
    inputRefs: '', outputRequirement: '', predecessorIds: [], handoffDate: '', isMilestone: false,
    note: '', done: false, ...extra,
  }
}

function fixture(): PlanNode[] {
  return [
    node('a', null, 0, 'A'),
    node('a1', 'a', 0, 'A1'),
    node('a2', 'a', 1, 'A2'),
    node('a2x', 'a2', 0, 'A2X'),
    node('b', null, 1, 'B'),
  ]
}

describe('WBS hierarchy', () => {
  it('computes stable WBS numbers from parent/order', () => {
    const ctx = wbsContext(fixture())
    expect([...ctx.wbs.entries()]).toEqual([
      ['a', '1'], ['a1', '1.1'], ['a2', '1.2'], ['a2x', '1.2.1'], ['b', '2'],
    ])
    expect(flattenWbs(ctx, new Set(['a'])).map((row) => row.wbs)).toEqual(['1', '1.1', '1.2', '2'])
  })

  it('moves a whole subtree across parents and renumbers siblings', () => {
    const result = moveNode(fixture(), 'a2', 'b', 0)
    expect(result.error).toBeNull()
    const ctx = wbsContext(result.nodes)
    expect(ctx.wbs.get('a2')).toBe('2.1')
    expect(ctx.wbs.get('a2x')).toBe('2.1.1')
    expect(ctx.wbs.get('a1')).toBe('1.1')
    expect(result.nodes.find((item) => item.id === 'a2')?.parentId).toBe('b')
    expect(result.nodes.find((item) => item.id === 'a2x')?.parentId).toBe('a2')
  })

  it('rejects moving into own descendant or under a milestone', () => {
    expect(moveNode(fixture(), 'a', 'a2', 0).error).toContain('子目录')
    const withMilestone = [...fixture(), node('m', null, 2, 'M', { isMilestone: true })]
    expect(moveNode(withMilestone, 'a1', 'm', 0).error).toContain('里程碑')
  })

  it('indents under the previous sibling and outdents after the parent', () => {
    const indented = indentNode(fixture(), 'a2')
    expect(indented.error).toBeNull()
    expect(indented.nodes.find((item) => item.id === 'a2')?.parentId).toBe('a1')
    const outdented = outdentNode(fixture(), 'a2x')
    expect(outdented.error).toBeNull()
    expect(outdented.nodes.find((item) => item.id === 'a2x')?.parentId).toBe('a')
  })

  it('duplicates a subtree with fresh ids and independent children', () => {
    const result = duplicateSubtree(fixture(), 'a2', 'p1')
    expect(result.error).toBeNull()
    expect(result.newId).toBeTruthy()
    const copy = result.nodes.find((item) => item.id === result.newId)!
    const copiedChild = result.nodes.find((item) => item.parentId === copy.id)
    expect(copy.parentId).toBe('a')
    expect(copy.name).toContain('副本')
    expect(copiedChild).toBeTruthy()
    expect(copiedChild?.id).not.toBe('a2x')
  })

  it('deletes a whole subtree and clears dangling predecessor references', () => {
    const nodes = [
      ...fixture(),
      node('dependent', null, 2, 'Dependent', { predecessorIds: ['a2x'], handoffDate: '2026-11-01' }),
    ]
    const result = deleteSubtree(nodes, 'a2')
    expect(result.removedIds).toEqual(['a2', 'a2x'])
    const dependent = result.nodes.find((item) => item.id === 'dependent')!
    expect(dependent.predecessorIds).toEqual([])
    expect(dependent.handoffDate).toBe('')
  })
})
