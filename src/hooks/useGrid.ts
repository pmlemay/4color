import { useState, useCallback, useRef } from 'react'
import { CellData, CellLabel, CellPosition, InputMode, LabelAlign, MarkShape, AutoCrossRule, EdgeDescriptor, CellTexture } from '../types'
import { MarkTarget } from '../utils/gridHitTest'
import { createEmptyGrid } from '../utils/puzzleIO'
import { applyBordersToSelection } from '../utils/borders'
import { getAutoCrossTargets } from '../utils/autoCross'

const MAX_NOTES = 9
const MAX_UNDO = 500

/** For each side, the neighbour that shares it and the side it shares. */
const OPPOSITE_SIDES: Record<number, { dr: number; dc: number; nSide: 0 | 1 | 2 | 3 }> = {
  0: { dr: -1, dc: 0, nSide: 2 },
  1: { dr: 0, dc: 1, nSide: 3 },
  2: { dr: 1, dc: 0, nSide: 0 },
  3: { dr: 0, dc: -1, nSide: 1 },
}

function cloneGrid(grid: CellData[][]): CellData[][] {
  return grid.map(row => row.map(cell => ({
    ...cell,
    notes: [...cell.notes],
    borders: [...cell.borders] as [number, number, number, number],
    fixedBorders: [...cell.fixedBorders] as [number, number, number, number],
    edgeCrosses: [...cell.edgeCrosses] as [boolean, boolean, boolean, boolean],
    edgeDirections: [...(cell.edgeDirections || [0,0,0,0])] as [number, number, number, number],
    lines: [...cell.lines] as [boolean, boolean, boolean, boolean],
    fixedLines: [...cell.fixedLines] as [boolean, boolean, boolean, boolean],
    fixedEdgeMarks: [...cell.fixedEdgeMarks] as [MarkShape | null, MarkShape | null, MarkShape | null, MarkShape | null],
    fixedVertexMarks: [...cell.fixedVertexMarks] as [MarkShape | null, MarkShape | null, MarkShape | null, MarkShape | null],
    edgeImages: [...(cell.edgeImages || [null, null, null, null])] as [string | null, string | null, string | null, string | null],
  })))
}

// Clone for undo/redo — strips transient `selected` flag so undo
// snapshots don't contain stale selection state
function cloneForUndo(grid: CellData[][]): CellData[][] {
  return grid.map(row => row.map(cell => ({
    ...cell,
    selected: false,
    notes: [...cell.notes],
    borders: [...cell.borders] as [number, number, number, number],
    fixedBorders: [...cell.fixedBorders] as [number, number, number, number],
    edgeCrosses: [...cell.edgeCrosses] as [boolean, boolean, boolean, boolean],
    edgeDirections: [...(cell.edgeDirections || [0,0,0,0])] as [number, number, number, number],
    lines: [...cell.lines] as [boolean, boolean, boolean, boolean],
    fixedLines: [...cell.fixedLines] as [boolean, boolean, boolean, boolean],
    fixedEdgeMarks: [...cell.fixedEdgeMarks] as [MarkShape | null, MarkShape | null, MarkShape | null, MarkShape | null],
    fixedVertexMarks: [...cell.fixedVertexMarks] as [MarkShape | null, MarkShape | null, MarkShape | null, MarkShape | null],
    edgeImages: [...(cell.edgeImages || [null, null, null, null])] as [string | null, string | null, string | null, string | null],
  })))
}

export function useGrid(initialRows: number, initialCols: number) {
  const [grid, setGridRaw] = useState<CellData[][]>(() =>
    createEmptyGrid(initialRows, initialCols)
  )
  const gridRef = useRef(grid)
  gridRef.current = grid
  // Wrap setGrid to also update the ref synchronously, so unmount cleanup
  // always sees the latest grid even if React hasn't re-rendered yet.
  const setGrid = useCallback((updater: CellData[][] | ((prev: CellData[][]) => CellData[][])) => {
    setGridRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater
      gridRef.current = next
      return next
    })
  }, [])

  const [selection, setSelectionRaw] = useState<CellPosition[]>([])
  const selectionRef = useRef<CellPosition[]>([])
  const setSelection = useCallback((s: CellPosition[]) => { selectionRef.current = s; setSelectionRaw(s) }, [])
  const [inputMode, setInputModeRaw] = useState<InputMode>('normal')
  const undoStack = useRef<CellData[][][]>([])
  const redoStack = useRef<CellData[][][]>([])
  const crossAction = useRef<boolean>(true) // true = add X, false = remove X
  const crossDragActive = useRef(false)
  const borderDragBase = useRef<CellData[][] | null>(null) // pre-drag snapshot for border mode
  const borderDragRemoving = useRef(false)
  const colorDragActive = useRef(false)
  const colorDragAction = useRef<string | null>(null) // target color value for this drag (null = erase)
  const markDragActive = useRef(false)
  const markDragAction = useRef<MarkShape | null>(null)
  const fixedMarkDragActive = useRef(false)
  const fixedMarkDragAction = useRef<MarkShape | null>(null)
  const [activeColor, setActiveColor] = useState<string | null>(null)
  const [activeMark, setActiveMark] = useState<MarkShape | null>(null)
  const [activeTexture, setActiveTexture] = useState<CellTexture | null>(null)
  const textureDragActive = useRef(false)
  const textureDragAction = useRef<CellTexture | null>(null)
  const autoCrossRulesRef = useRef<AutoCrossRule[]>([])
  const puzzleTypeRef = useRef('')
  const uniqueValuesRef = useRef(false)

  const setAutoCrossRules = useCallback((rules: AutoCrossRule[]) => {
    autoCrossRulesRef.current = rules
  }, [])

  const setUniqueValues = useCallback((unique: boolean) => {
    uniqueValuesRef.current = unique
  }, [])

  const setPuzzleType = useCallback((type: string) => {
    puzzleTypeRef.current = type
  }, [])

  const setInputMode = useCallback((mode: InputMode) => {
    setInputModeRaw(mode)
    if (mode !== 'color' && mode !== 'fixedColor') {
      setActiveColor(null)
    }
    if (mode !== 'mark' && mode !== 'fixedMark') {
      setActiveMark(null)
    }
    if (mode !== 'fixedTexture') {
      setActiveTexture(null)
    }
  }, [])

  const setGridWithUndo = useCallback((updater: CellData[][] | ((prev: CellData[][]) => CellData[][])) => {
    // Push current state to undo BEFORE the updater — avoids side effects
    // inside setGrid updater which React may call more than once (StrictMode)
    undoStack.current.push(cloneForUndo(gridRef.current))
    if (undoStack.current.length > MAX_UNDO) undoStack.current.shift()
    redoStack.current = []
    setGrid(prev => typeof updater === 'function' ? updater(prev) : updater)
  }, [])

  const undo = useCallback(() => {
    const prev = undoStack.current.pop()
    if (!prev) return
    redoStack.current.push(cloneForUndo(gridRef.current))
    if (redoStack.current.length > MAX_UNDO) redoStack.current.shift()
    setGrid(prev)
    setSelection([])
  }, [])

  const redo = useCallback(() => {
    const next = redoStack.current.pop()
    if (!next) return
    undoStack.current.push(cloneForUndo(gridRef.current))
    if (undoStack.current.length > MAX_UNDO) undoStack.current.shift()
    setGrid(next)
    setSelection([])
  }, [])

  const prevSelection = useRef<CellPosition[]>([])
  const clearSelection = useCallback(() => {
    prevSelection.current = selectionRef.current
    setGrid(prev => prev.map(row => row.map(cell => ({ ...cell, selected: false }))))
    setSelection([])
  }, [])

  const onDragChange = useCallback((sel: CellPosition[]) => {
    if (sel.length === 0) return

    if ((inputMode === 'color' || inputMode === 'fixedColor') && activeColor !== null) {
      const field = inputMode === 'fixedColor' ? 'fixedColor' : 'color'
      const isErase = activeColor === '0'
      setGrid(prev => {
        if (!colorDragActive.current) {
          colorDragActive.current = true
          undoStack.current.push(cloneForUndo(prev))
          if (undoStack.current.length > MAX_UNDO) undoStack.current.shift()
          redoStack.current = []
          // Determine paint vs erase from the first cell (like cross mode)
          if (isErase) {
            colorDragAction.current = null
          } else {
            colorDragAction.current = prev[sel[0].row][sel[0].col][field] === activeColor ? null : activeColor
          }
        }
        const targetValue = colorDragAction.current
        const isNurikabe = puzzleTypeRef.current === 'nurikabe'
        const needsUpdate = sel.some(pos => prev[pos.row][pos.col][field] !== targetValue || (isNurikabe && targetValue && prev[pos.row][pos.col].mark === 'dot'))
        if (!needsUpdate) return prev
        const newGrid = cloneGrid(prev)
        for (const pos of sel) {
          newGrid[pos.row][pos.col][field] = targetValue
          if (isNurikabe && targetValue) {
            newGrid[pos.row][pos.col].mark = null
          }
        }
        return newGrid
      })
      return
    }

    if (inputMode === 'cross') {
      setGrid(prev => {
        if (!crossDragActive.current) {
          crossDragActive.current = true
          undoStack.current.push(cloneForUndo(prev))
          if (undoStack.current.length > MAX_UNDO) undoStack.current.shift()
          redoStack.current = []
          crossAction.current = !prev[sel[0].row][sel[0].col].crossed
        }
        const eligible = sel.filter(pos => { const c = prev[pos.row][pos.col]; return !c.value && !c.fixedValue && !c.mark && !c.fixedMark })
        const needsUpdate = eligible.some(pos => prev[pos.row][pos.col].crossed !== crossAction.current)
        if (!needsUpdate) return prev
        const newGrid = cloneGrid(prev)
        for (const pos of eligible) {
          newGrid[pos.row][pos.col].crossed = crossAction.current
        }
        return newGrid
      })
      return
    }

    if (inputMode === 'mark' && activeMark !== null) {
      const ARROW_EDGE_M: Record<string, 0 | 1 | 2 | 3> = {
        arrowLeft: 0, arrowUp: 1, arrowRight: 2, arrowDown: 3,
      }
      const FIXED_CENTER_M = new Set(['dashV', 'dashH'])
      const arrowSideM = ARROW_EDGE_M[activeMark]
      const isFixedCenter = FIXED_CENTER_M.has(activeMark)
      setGrid(prev => {
        if (!markDragActive.current) {
          markDragActive.current = true
          undoStack.current.push(cloneForUndo(prev))
          if (undoStack.current.length > MAX_UNDO) undoStack.current.shift()
          redoStack.current = []
          const firstCell = prev[sel[0].row][sel[0].col]
          markDragAction.current = arrowSideM !== undefined
            ? (firstCell.fixedEdgeMarks[arrowSideM] === activeMark ? null : activeMark)
            : isFixedCenter
              ? (firstCell.fixedMark === activeMark ? null : activeMark)
              : (firstCell.mark === activeMark ? null : activeMark)
        }
        const targetValue = markDragAction.current
        const eligible = sel.filter(pos => !prev[pos.row][pos.col].crossed && !prev[pos.row][pos.col].value && !prev[pos.row][pos.col].fixedValue)
        const needsUpdate = eligible.some(pos => arrowSideM !== undefined
          ? prev[pos.row][pos.col].fixedEdgeMarks[arrowSideM] !== targetValue
          : isFixedCenter
            ? prev[pos.row][pos.col].fixedMark !== targetValue
            : prev[pos.row][pos.col].mark !== targetValue)
        if (!needsUpdate) return prev
        const newGrid = cloneGrid(prev)
        for (const pos of eligible) {
          if (arrowSideM !== undefined) {
            newGrid[pos.row][pos.col].fixedEdgeMarks[arrowSideM] = targetValue
          } else if (isFixedCenter) {
            newGrid[pos.row][pos.col].fixedMark = targetValue
          } else {
            newGrid[pos.row][pos.col].mark = targetValue
          }
        }
        return newGrid
      })
      return
    }

    if (inputMode === 'fixedMark' && activeMark !== null) {
      const ARROW_EDGE: Record<string, 0 | 1 | 2 | 3> = {
        arrowLeft: 0, arrowUp: 1, arrowRight: 2, arrowDown: 3,
      }
      const arrowSide = ARROW_EDGE[activeMark]
      setGrid(prev => {
        if (!fixedMarkDragActive.current) {
          fixedMarkDragActive.current = true
          undoStack.current.push(cloneForUndo(prev))
          if (undoStack.current.length > MAX_UNDO) undoStack.current.shift()
          redoStack.current = []
          const firstCell = prev[sel[0].row][sel[0].col]
          if (arrowSide !== undefined) {
            fixedMarkDragAction.current = firstCell.fixedEdgeMarks[arrowSide] === activeMark ? null : activeMark
          } else {
            fixedMarkDragAction.current = firstCell.fixedMark === activeMark ? null : activeMark
          }
        }
        const targetValue = fixedMarkDragAction.current
        const needsUpdate = sel.some(pos => {
          const c = prev[pos.row][pos.col]
          return arrowSide !== undefined
            ? c.fixedEdgeMarks[arrowSide] !== targetValue
            : c.fixedMark !== targetValue
        })
        if (!needsUpdate) return prev
        const newGrid = cloneGrid(prev)
        for (const pos of sel) {
          if (arrowSide !== undefined) {
            newGrid[pos.row][pos.col].fixedEdgeMarks[arrowSide] = targetValue
          } else {
            newGrid[pos.row][pos.col].fixedMark = targetValue
          }
        }
        return newGrid
      })
      return
    }

    if (inputMode === 'fixedTexture' && activeTexture !== null) {
      setGrid(prev => {
        if (!textureDragActive.current) {
          textureDragActive.current = true
          undoStack.current.push(cloneForUndo(prev))
          if (undoStack.current.length > MAX_UNDO) undoStack.current.shift()
          redoStack.current = []
          const firstCell = prev[sel[0].row][sel[0].col]
          const matches = firstCell.fixedTexture?.type === activeTexture.type && firstCell.fixedTexture?.variant === activeTexture.variant
          textureDragAction.current = matches ? null : activeTexture
        }
        const targetValue = textureDragAction.current
        const needsUpdate = sel.some(pos => {
          const ft = prev[pos.row][pos.col].fixedTexture
          if (targetValue === null) return ft !== null
          return ft?.type !== targetValue.type || ft?.variant !== targetValue.variant
        })
        if (!needsUpdate) return prev
        const newGrid = cloneGrid(prev)
        for (const pos of sel) {
          newGrid[pos.row][pos.col].fixedTexture = targetValue ? { ...targetValue } : null
        }
        return newGrid
      })
      return
    }

    if (inputMode === 'border') {
      setGrid(prev => {
        if (!borderDragBase.current) {
          // First call — save base snapshot and push undo
          borderDragBase.current = cloneGrid(prev)
          undoStack.current.push(cloneForUndo(prev))
          if (undoStack.current.length > MAX_UNDO) undoStack.current.shift()
          redoStack.current = []
          // Determine if we're removing: only if first cell has all 4 borders active
          const firstCell = borderDragBase.current[sel[0].row][sel[0].col]
          borderDragRemoving.current = firstCell.borders.every(b => b > 0)
        }
        // Always recalculate from the base snapshot
        const base = borderDragBase.current
        if (borderDragRemoving.current) {
          // Remove user borders from selected cells + neighbor matching sides
          const newGrid = cloneGrid(base)
          const rows = newGrid.length
          const cols = newGrid[0].length
          const NEIGHBORS: [number, number, number, number][] = [
            [-1, 0, 0, 2], [0, 1, 1, 3], [1, 0, 2, 0], [0, -1, 3, 1],
          ]
          for (const pos of sel) {
            const cell = newGrid[pos.row][pos.col]
            for (const [dr, dc, side, nSide] of NEIGHBORS) {
              if (cell.fixedBorders[side] === 0) {
                cell.borders[side] = 0
                const nr = pos.row + dr, nc = pos.col + dc
                if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
                  const neighbor = newGrid[nr][nc]
                  if (neighbor.fixedBorders[nSide] === 0) {
                    neighbor.borders[nSide] = 0
                  }
                }
              }
            }
          }
          return newGrid
        } else {
          // Apply perimeter borders with merge — returns full grid
          // (also removes shared walls with adjacent existing bordered regions)
          return applyBordersToSelection(base, sel)
        }
      })
      return
    }

    if (inputMode === 'fixedBorder') {
      setGrid(prev => {
        if (!borderDragBase.current) {
          borderDragBase.current = cloneGrid(prev)
          undoStack.current.push(cloneForUndo(prev))
          if (undoStack.current.length > MAX_UNDO) undoStack.current.shift()
          redoStack.current = []
          const firstCell = borderDragBase.current[sel[0].row][sel[0].col]
          borderDragRemoving.current = firstCell.fixedBorders.every(b => b > 0)
        }
        const base = borderDragBase.current
        const newGrid = cloneGrid(base)
        const rows = newGrid.length
        const cols = newGrid[0].length
        const NEIGHBORS: [number, number, number, number][] = [
          [-1, 0, 0, 2], [0, 1, 1, 3], [1, 0, 2, 0], [0, -1, 3, 1],
        ]
        if (borderDragRemoving.current) {
          for (const pos of sel) {
            const cell = newGrid[pos.row][pos.col]
            for (const [dr, dc, side, nSide] of NEIGHBORS) {
              cell.fixedBorders[side] = 0
              cell.borders[side] = 0
              const nr = pos.row + dr, nc = pos.col + dc
              if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
                const neighbor = newGrid[nr][nc]
                neighbor.fixedBorders[nSide] = 0
                neighbor.borders[nSide] = 0
              }
            }
          }
        } else {
          const selSet = new Set(sel.map(s => `${s.row},${s.col}`))
          for (const pos of sel) {
            for (const [dr, dc, side, nSide] of NEIGHBORS) {
              const isPerimeter = !selSet.has(`${pos.row + dr},${pos.col + dc}`)
              if (!isPerimeter) continue
              newGrid[pos.row][pos.col].fixedBorders[side] = 1
              newGrid[pos.row][pos.col].borders[side] = 1
              newGrid[pos.row][pos.col].edgeCrosses[side] = false
              const nr = pos.row + dr, nc = pos.col + dc
              if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
                newGrid[nr][nc].fixedBorders[nSide] = 1
                newGrid[nr][nc].borders[nSide] = 1
                newGrid[nr][nc].edgeCrosses[nSide] = false
              }
            }
          }
        }
        return newGrid
      })
      return
    }
  }, [inputMode, activeColor, activeMark, activeTexture])

  const commitSelection = useCallback((sel: CellPosition[], ctrlHeld?: boolean) => {
    // Color mode with active color: already applied live, reset flag
    if ((inputMode === 'color' || inputMode === 'fixedColor') && activeColor !== null) {
      colorDragActive.current = false
      return
    }
    // Texture mode: already applied live during drag, just reset flag
    if (inputMode === 'fixedTexture' && activeTexture !== null) {
      textureDragActive.current = false
      return
    }
    // Cross mode: already applied live during drag, just reset flag
    if (inputMode === 'cross') {
      crossDragActive.current = false
      return
    }
    // Mark mode: already applied live during drag, just reset flag
    if (inputMode === 'mark' && activeMark !== null) {
      markDragActive.current = false
      return
    }
    // Fixed mark mode: already applied live during drag, just reset flag
    if (inputMode === 'fixedMark' && activeMark !== null) {
      fixedMarkDragActive.current = false
      return
    }
    // Border mode: already applied live during drag, just reset
    if (inputMode === 'border' || inputMode === 'fixedBorder') {
      borderDragBase.current = null
      return
    }
    // Normal modes: commit selection highlight
    if (ctrlHeld) {
      // Ctrl: accumulate selection.
      // If the first cell of the drag was already selected → remove mode (deselect dragged cells).
      // Otherwise → add mode (add dragged cells to selection).
      const currentGrid = gridRef.current
      const newSelKeys = new Set(sel.map(p => `${p.row},${p.col}`))
      const prevSelected: CellPosition[] = []
      for (let ri = 0; ri < currentGrid.length; ri++) {
        for (let ci = 0; ci < currentGrid[ri].length; ci++) {
          if (currentGrid[ri][ci].selected) prevSelected.push({ row: ri, col: ci })
        }
      }
      const prevKeys = new Set(prevSelected.map(p => `${p.row},${p.col}`))
      const firstWasSelected = sel.length > 0 && prevKeys.has(`${sel[0].row},${sel[0].col}`)
      const removing = firstWasSelected
      const merged: CellPosition[] = []
      for (const p of prevSelected) {
        if (removing && newSelKeys.has(`${p.row},${p.col}`)) continue
        merged.push(p)
      }
      if (!removing) {
        for (const p of sel) {
          if (!prevKeys.has(`${p.row},${p.col}`)) merged.push(p)
        }
      }
      setGrid(prev => {
        const newGrid = prev.map(row => row.map(cell => ({ ...cell, selected: false })))
        for (const pos of merged) {
          if (newGrid[pos.row]?.[pos.col]) newGrid[pos.row][pos.col].selected = true
        }
        return newGrid
      })
      setSelection(merged)
    } else {
      // Single click on the only previously selected cell → deselect
      if (sel.length === 1 && prevSelection.current.length === 1 &&
          sel[0].row === prevSelection.current[0].row &&
          sel[0].col === prevSelection.current[0].col) {
        setSelection([])
        return
      }
      setGrid(prev => {
        const newGrid = prev.map(row => row.map(cell => ({ ...cell })))
        for (const pos of sel) {
          if (newGrid[pos.row]?.[pos.col]) {
            newGrid[pos.row][pos.col].selected = true
          }
        }
        return newGrid
      })
      setSelection(sel)
    }
  }, [inputMode, activeColor, activeMark, activeTexture, setGridWithUndo])

  // Takes cells rather than the selection so a Murdoku long-press can place on the pressed cell.
  const applyValueToCells = useCallback(
    (cells: CellPosition[], value: string, withUndo = true) => {
      if (cells.length === 0) return
      const setter = withUndo ? setGridWithUndo : setGrid
      setter(prev => {
        const newGrid = cloneGrid(prev)
        const eligible = cells.filter(pos => !newGrid[pos.row][pos.col].crossed)
        if (eligible.length === 0) return prev
        const allHaveValue = eligible.every(
          pos => newGrid[pos.row][pos.col].value === value
        )
        const newValue = allHaveValue ? null : value
        for (const pos of eligible) {
          newGrid[pos.row][pos.col].value = newValue
        }
        // One cell per value (Murdoku suspects): placing it clears the value's notes and its other placement.
        if (newValue !== null && uniqueValuesRef.current) {
          const placedKeys = new Set(eligible.map(pos => `${pos.row},${pos.col}`))
          newGrid.forEach((row, r) => row.forEach((cell, c) => {
            cell.notes = cell.notes.filter(note => note !== newValue)
            if (cell.value === newValue && !placedKeys.has(`${r},${c}`)) cell.value = null
          }))
        }
        // Auto-cross: when setting a value (not erasing), cross eligible cells
        const rules = autoCrossRulesRef.current
        if (newValue !== null && rules.length > 0) {
          const rows = newGrid.length
          const cols = newGrid[0].length
          const targets = getAutoCrossTargets(cells, rules, rows, cols)
          for (const t of targets) {
            const cell = newGrid[t.row][t.col]
            if (!cell.value && !cell.fixedValue && !cell.mark && !cell.fixedMark) {
              cell.crossed = true
            }
          }
        }
        return newGrid
      })
    },
    [setGridWithUndo, setGrid]
  )

  const applyValue = useCallback(
    (value: string) => applyValueToCells(selection, value),
    [selection, applyValueToCells]
  )

  const applyColor = useCallback(
    (value: string) => {
      if (selection.length === 0) return
      setGridWithUndo(prev => {
        const newGrid = cloneGrid(prev)
        const allHaveColor = selection.every(
          pos => newGrid[pos.row][pos.col].color === value
        )
        for (const pos of selection) {
          newGrid[pos.row][pos.col].color = allHaveColor ? null : value
        }
        return newGrid
      })
    },
    [selection, setGridWithUndo]
  )

  const eraseColor = useCallback(() => {
    if (selection.length === 0) return
    const field = inputMode === 'fixedColor' ? 'fixedColor' : 'color'
    setGridWithUndo(prev => {
      const newGrid = cloneGrid(prev)
      for (const pos of selection) {
        newGrid[pos.row][pos.col][field] = null
      }
      return newGrid
    })
  }, [selection, inputMode, setGridWithUndo])

  const applyFixedValue = useCallback(
    (value: string) => {
      if (selection.length === 0) return
      setGridWithUndo(prev => {
        const newGrid = cloneGrid(prev)
        const allHaveFixed = selection.every(
          pos => newGrid[pos.row][pos.col].fixedValue === value
        )
        for (const pos of selection) {
          newGrid[pos.row][pos.col].fixedValue = allHaveFixed ? null : value
        }
        return newGrid
      })
    },
    [selection, setGridWithUndo]
  )

  const applyFixedColor = useCallback(
    (value: string) => {
      if (selection.length === 0) return
      setGridWithUndo(prev => {
        const newGrid = cloneGrid(prev)
        const allHaveFixedColor = selection.every(
          pos => newGrid[pos.row][pos.col].fixedColor === value
        )
        for (const pos of selection) {
          newGrid[pos.row][pos.col].fixedColor = allHaveFixedColor ? null : value
        }
        return newGrid
      })
    },
    [selection, setGridWithUndo]
  )

  const addNote = useCallback(
    (value: string) => {
      if (selection.length === 0) return
      setGridWithUndo(prev => {
        const newGrid = cloneGrid(prev)
        for (const pos of selection) {
          const cell = newGrid[pos.row][pos.col]
          if (cell.crossed) continue
          const idx = cell.notes.indexOf(value)
          if (idx !== -1) {
            cell.notes.splice(idx, 1)
          } else if (cell.notes.length < MAX_NOTES) {
            cell.notes.push(value)
          }
        }
        return newGrid
      })
    },
    [selection, setGridWithUndo]
  )

  // Adds or removes one note on specific cells, so a Murdoku letter drag keeps its first
  // cell's action. Cells showing a value are skipped: a note there would be invisible.
  const setNoteOnCells = useCallback(
    (cells: CellPosition[], value: string, present: boolean, withUndo: boolean) => {
      if (cells.length === 0) return
      const setter = withUndo ? setGridWithUndo : setGrid
      setter(prev => {
        const newGrid = cloneGrid(prev)
        for (const pos of cells) {
          const cell = newGrid[pos.row][pos.col]
          if (cell.crossed || cell.value || cell.fixedValue) continue
          const idx = cell.notes.indexOf(value)
          if (!present && idx !== -1) {
            cell.notes.splice(idx, 1)
          } else if (present && idx === -1 && cell.notes.length < MAX_NOTES) {
            cell.notes.push(value)
          }
        }
        return newGrid
      })
    },
    [setGridWithUndo, setGrid]
  )

  const applyLabel = useCallback(
    (align: LabelAlign, label: CellLabel) => {
      if (selection.length === 0) return
      setGridWithUndo(prev => {
        const newGrid = cloneGrid(prev)
        for (const pos of selection) {
          const cell = newGrid[pos.row][pos.col]
          const existing = cell.labels[align]
          // Re-applying an identical label clears it, so Apply doubles as a toggle
          const unchanged = existing?.text === label.text
            && existing?.showThroughFog === label.showThroughFog
            && existing?.revealWithFog === label.revealWithFog
            && existing?.bold === label.bold
            && existing?.size === label.size
          cell.labels = { ...cell.labels, [align]: unchanged ? null : { ...label } }
        }
        return newGrid
      })
    },
    [selection, setGridWithUndo]
  )

  const removeLabel = useCallback((align: LabelAlign) => {
    if (selection.length === 0) return
    setGridWithUndo(prev => {
      const newGrid = cloneGrid(prev)
      for (const pos of selection) {
        newGrid[pos.row][pos.col].labels = { ...newGrid[pos.row][pos.col].labels, [align]: null }
      }
      return newGrid
    })
  }, [selection, setGridWithUndo])

  const toggleCross = useCallback(() => {
    if (selection.length === 0) return
    setGridWithUndo(prev => {
      const newGrid = cloneGrid(prev)
      const eligible = selection.filter(pos => { const c = newGrid[pos.row][pos.col]; return !c.value && !c.fixedValue && !c.mark && !c.fixedMark })
      if (eligible.length === 0) return prev
      const allCrossed = eligible.every(pos => newGrid[pos.row][pos.col].crossed)
      for (const pos of eligible) {
        newGrid[pos.row][pos.col].crossed = !allCrossed
      }
      return newGrid
    })
  }, [selection, setGridWithUndo])

  const toggleMark = useCallback((shape: MarkShape) => {
    if (selection.length === 0) return
    const ARROW_EDGE_TM: Record<string, 0 | 1 | 2 | 3> = {
      arrowLeft: 0, arrowUp: 1, arrowRight: 2, arrowDown: 3,
    }
    const FIXED_CENTER_MARKS = new Set(['dashV', 'dashH'])
    const arrowSideTM = ARROW_EDGE_TM[shape]
    setGridWithUndo(prev => {
      const newGrid = cloneGrid(prev)
      const eligible = selection.filter(pos => !newGrid[pos.row][pos.col].crossed && !newGrid[pos.row][pos.col].value && !newGrid[pos.row][pos.col].fixedValue)
      if (eligible.length === 0) return prev
      if (arrowSideTM !== undefined) {
        const allHave = eligible.every(pos => newGrid[pos.row][pos.col].fixedEdgeMarks[arrowSideTM] === shape)
        const placing = !allHave
        for (const pos of eligible) {
          newGrid[pos.row][pos.col].fixedEdgeMarks[arrowSideTM] = placing ? shape : null
        }
        return newGrid
      }
      if (FIXED_CENTER_MARKS.has(shape)) {
        const allHave = eligible.every(pos => newGrid[pos.row][pos.col].fixedMark === shape)
        const placing = !allHave
        for (const pos of eligible) {
          newGrid[pos.row][pos.col].fixedMark = placing ? shape : null
        }
        return newGrid
      }
      const allHaveMark = eligible.every(pos => newGrid[pos.row][pos.col].mark === shape)
      const placing = !allHaveMark
      for (const pos of eligible) {
        newGrid[pos.row][pos.col].mark = placing ? shape : null
      }
      return newGrid
    })
  }, [selection, setGridWithUndo])

  const eraseMark = useCallback(() => {
    if (selection.length === 0) return
    setGridWithUndo(prev => {
      const newGrid = cloneGrid(prev)
      for (const pos of selection) {
        newGrid[pos.row][pos.col].mark = null
      }
      return newGrid
    })
  }, [selection, setGridWithUndo])

  const toggleFixedMark = useCallback((target: MarkTarget, shape: MarkShape) => {
    // Arrow marks on center clicks: route to their default edge
    const ARROW_EDGE: Record<string, 0 | 1 | 2 | 3> = {
      arrowLeft: 0,   // top
      arrowUp: 1,     // right
      arrowRight: 2,  // bottom
      arrowDown: 3,   // left
    }
    const arrowSide = ARROW_EDGE[shape]
    if (arrowSide !== undefined && target.type === 'center') {
      const row = target.row
      const col = target.col
      setGridWithUndo(prev => {
        const newGrid = cloneGrid(prev)
        const cell = newGrid[row][col]
        cell.fixedEdgeMarks[arrowSide] = cell.fixedEdgeMarks[arrowSide] === shape ? null : shape
        return newGrid
      })
      return
    }
    // Dashes always go to center fixedMark, regardless of click target
    const FIXED_CENTER = new Set(['dashV', 'dashH'])
    if (FIXED_CENTER.has(shape)) {
      const { row, col } = target
      setGridWithUndo(prev => {
        const newGrid = cloneGrid(prev)
        const cell = newGrid[row][col]
        cell.fixedMark = cell.fixedMark === shape ? null : shape
        return newGrid
      })
      return
    }
    setGridWithUndo(prev => {
      const newGrid = cloneGrid(prev)
      const rows = newGrid.length
      const cols = newGrid[0].length

      if (target.type === 'center') {
        const cell = newGrid[target.row][target.col]
        cell.fixedMark = cell.fixedMark === shape ? null : shape
      } else if (target.type === 'edge') {
        const { row, col, side } = target
        const cell = newGrid[row][col]
        cell.fixedEdgeMarks[side] = cell.fixedEdgeMarks[side] === shape ? null : shape
        // Sync neighbor's matching side (skip for arrows — they belong to one cell)
        if (ARROW_EDGE[shape] === undefined) {
          const OPPOSITE: Record<number, { dr: number; dc: number; nSide: 0 | 1 | 2 | 3 }> = {
            0: { dr: -1, dc: 0, nSide: 2 },
            1: { dr: 0, dc: 1, nSide: 3 },
            2: { dr: 1, dc: 0, nSide: 0 },
            3: { dr: 0, dc: -1, nSide: 1 },
          }
          const opp = OPPOSITE[side]
          const nr = row + opp.dr, nc = col + opp.dc
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
            newGrid[nr][nc].fixedEdgeMarks[opp.nSide] = cell.fixedEdgeMarks[side]
          }
        }
      } else if (target.type === 'vertex') {
        const { row, col, corner } = target
        const cell = newGrid[row][col]
        cell.fixedVertexMarks[corner] = cell.fixedVertexMarks[corner] === shape ? null : shape
        // Sync all cells sharing this vertex
        const newVal = cell.fixedVertexMarks[corner]
        // corner 0=TL, 1=TR, 2=BR, 3=BL
        // Neighbors sharing the same vertex point:
        const VERTEX_NEIGHBORS: Record<number, { dr: number; dc: number; nCorner: 0 | 1 | 2 | 3 }[]> = {
          0: [{ dr: -1, dc: 0, nCorner: 3 }, { dr: -1, dc: -1, nCorner: 2 }, { dr: 0, dc: -1, nCorner: 1 }], // TL
          1: [{ dr: -1, dc: 0, nCorner: 2 }, { dr: -1, dc: 1, nCorner: 3 }, { dr: 0, dc: 1, nCorner: 0 }],   // TR
          2: [{ dr: 1, dc: 0, nCorner: 1 }, { dr: 1, dc: 1, nCorner: 0 }, { dr: 0, dc: 1, nCorner: 3 }],     // BR
          3: [{ dr: 1, dc: 0, nCorner: 0 }, { dr: 1, dc: -1, nCorner: 1 }, { dr: 0, dc: -1, nCorner: 2 }],   // BL
        }
        for (const nb of VERTEX_NEIGHBORS[corner]) {
          const nr = row + nb.dr, nc = col + nb.dc
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
            newGrid[nr][nc].fixedVertexMarks[nb.nCorner] = newVal
          }
        }
      }
      return newGrid
    })
  }, [setGridWithUndo])

  const applyFixedTexture = useCallback(
    (texture: CellTexture) => {
      if (selection.length === 0) return
      setGridWithUndo(prev => {
        const newGrid = cloneGrid(prev)
        const allMatch = selection.every(pos => {
          const ft = newGrid[pos.row][pos.col].fixedTexture
          return ft?.type === texture.type && ft?.variant === texture.variant
        })
        for (const pos of selection) {
          newGrid[pos.row][pos.col].fixedTexture = allMatch ? null : { ...texture }
        }
        return newGrid
      })
    },
    [selection, setGridWithUndo]
  )

  const removeFixedTexture = useCallback(() => {
    if (selection.length === 0) return
    setGridWithUndo(prev => {
      const newGrid = cloneGrid(prev)
      for (const pos of selection) {
        newGrid[pos.row][pos.col].fixedTexture = null
      }
      return newGrid
    })
  }, [selection, setGridWithUndo])

  const applyImage = useCallback(
    (imageBase64: string) => {
      if (selection.length === 0) return
      setGridWithUndo(prev => {
        const newGrid = cloneGrid(prev)
        const allHaveImage = selection.every(pos => newGrid[pos.row][pos.col].image === imageBase64)
        for (const pos of selection) {
          newGrid[pos.row][pos.col].image = allHaveImage ? null : imageBase64
        }
        return newGrid
      })
    },
    [selection, setGridWithUndo]
  )

  const removeImage = useCallback(() => {
    if (selection.length === 0) return
    setGridWithUndo(prev => {
      const newGrid = cloneGrid(prev)
      for (const pos of selection) {
        newGrid[pos.row][pos.col].image = null
      }
      return newGrid
    })
  }, [selection, setGridWithUndo])

  /**
   * Place/remove an image on a single edge, mirrored onto the neighbour's matching side.
   * `mode` 'toggle' clears the edge when it already holds this image, 'place' always sets,
   * 'remove' always clears. `withUndo` false lets a drag paint many edges under one undo entry.
   */
  const setEdgeImage = useCallback((edge: EdgeDescriptor, image: string, mode: 'toggle' | 'place' | 'remove', withUndo = true) => {
    const setter = withUndo ? setGridWithUndo : setGrid
    setter(prev => {
      const rows = prev.length
      const cols = prev[0]?.length ?? 0
      const cell = prev[edge.row]?.[edge.col]
      if (!cell) return prev
      const current = cell.edgeImages[edge.side]
      const next = mode === 'remove' ? null
        : mode === 'place' ? image
        : (current === image ? null : image)
      if (current === next) return prev
      const newGrid = cloneGrid(prev)
      newGrid[edge.row][edge.col].edgeImages[edge.side] = next
      const opp = OPPOSITE_SIDES[edge.side]
      const nr = edge.row + opp.dr, nc = edge.col + opp.dc
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        newGrid[nr][nc].edgeImages[opp.nSide] = next
      }
      return newGrid
    })
  }, [setGrid, setGridWithUndo])

  const isEditorRef = useRef(false)
  const setIsEditor = useCallback((v: boolean) => { isEditorRef.current = v }, [])

  const clearValues = useCallback(() => {
    if (selection.length === 0) return
    setGridWithUndo(prev => {
      const newGrid = cloneGrid(prev)
      for (const pos of selection) {
        const cell = newGrid[pos.row][pos.col]
        cell.value = null
        cell.notes = []
        cell.color = null
        cell.crossed = false
        cell.mark = null
        cell.edgeCrosses = [false, false, false, false]
        cell.edgeDirections = [0, 0, 0, 0]
        cell.lines = [...cell.fixedLines] as [boolean, boolean, boolean, boolean]
        cell.borders = [...cell.fixedBorders] as [number, number, number, number]
        if (isEditorRef.current) {
          cell.fixedColor = null
          cell.fixedMark = null
          cell.fixedEdgeMarks = [null, null, null, null]
          cell.fixedVertexMarks = [null, null, null, null]
          cell.fixedLines = [false, false, false, false]
          cell.lines = [false, false, false, false]
          // Keep fixedTexture — remove via texture mode, not Delete
        }
      }
      return newGrid
    })
  }, [selection, setGridWithUndo])

  const applyBorders = useCallback(() => {
    if (selection.length === 0) return
    setGridWithUndo(prev => {
      // Only remove if all selected cells have all 4 borders active
      const allFullyBordered = selection.every(pos => {
        const cell = prev[pos.row][pos.col]
        return cell.borders.every(b => b > 0)
      })
      if (allFullyBordered) {
        // Remove only user-added borders, keep fixed borders + neighbor matching sides
        const newGrid = cloneGrid(prev)
        const rows = newGrid.length
        const cols = newGrid[0].length
        const NEIGHBORS: [number, number, number, number][] = [
          [-1, 0, 0, 2], [0, 1, 1, 3], [1, 0, 2, 0], [0, -1, 3, 1],
        ]
        for (const pos of selection) {
          const cell = newGrid[pos.row][pos.col]
          for (const [dr, dc, side, nSide] of NEIGHBORS) {
            if (cell.fixedBorders[side] === 0) {
              cell.borders[side] = 0
              const nr = pos.row + dr, nc = pos.col + dc
              if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
                const neighbor = newGrid[nr][nc]
                if (neighbor.fixedBorders[nSide] === 0) {
                  neighbor.borders[nSide] = 0
                }
              }
            }
          }
        }
        return newGrid
      } else {
        return applyBordersToSelection(prev, selection)
      }
    })
  }, [selection, setGridWithUndo])

  const commitEdges = useCallback((edges: EdgeDescriptor[]) => {
    if (edges.length === 0) return
    const rows = gridRef.current.length
    const cols = gridRef.current[0].length
    // Determine add or remove based on first edge's current state
    const first = edges[0]
    const firstCell = gridRef.current[first.row]?.[first.col]
    if (!firstCell) return
    const removing = firstCell.borders[first.side] > 0 && firstCell.fixedBorders[first.side] === 0

    setGridWithUndo(prev => {
      const newGrid = cloneGrid(prev)
      for (const edge of edges) {
        // Expand each edge to both cells it touches
        const pairs: { row: number; col: number; side: 0 | 1 | 2 | 3 }[] = [edge]
        const { row: r, col: c, side } = edge
        if (side === 0 && r > 0) pairs.push({ row: r - 1, col: c, side: 2 })
        if (side === 1 && c + 1 < cols) pairs.push({ row: r, col: c + 1, side: 3 })
        if (side === 2 && r + 1 < rows) pairs.push({ row: r + 1, col: c, side: 0 })
        if (side === 3 && c > 0) pairs.push({ row: r, col: c - 1, side: 1 })

        for (const p of pairs) {
          const cell = newGrid[p.row]?.[p.col]
          if (!cell) continue
          if (removing) {
            // Only remove if not a fixed border
            if (cell.fixedBorders[p.side] === 0) {
              cell.borders[p.side] = 0
            }
          } else {
            cell.borders[p.side] = 1
            // Clear edge cross when a border is placed over it
            cell.edgeCrosses[p.side] = false
          }
        }
      }
      return newGrid
    })
  }, [setGridWithUndo])

  const commitFixedEdges = useCallback((edges: EdgeDescriptor[]) => {
    if (edges.length === 0) return
    const rows = gridRef.current.length
    const cols = gridRef.current[0].length
    const first = edges[0]
    const firstCell = gridRef.current[first.row]?.[first.col]
    if (!firstCell) return
    const removing = firstCell.fixedBorders[first.side] > 0

    setGridWithUndo(prev => {
      const newGrid = cloneGrid(prev)
      for (const edge of edges) {
        const pairs: { row: number; col: number; side: 0 | 1 | 2 | 3 }[] = [edge]
        const { row: r, col: c, side } = edge
        if (side === 0 && r > 0) pairs.push({ row: r - 1, col: c, side: 2 })
        if (side === 1 && c + 1 < cols) pairs.push({ row: r, col: c + 1, side: 3 })
        if (side === 2 && r + 1 < rows) pairs.push({ row: r + 1, col: c, side: 0 })
        if (side === 3 && c > 0) pairs.push({ row: r, col: c - 1, side: 1 })

        for (const p of pairs) {
          const cell = newGrid[p.row]?.[p.col]
          if (!cell) continue
          if (removing) {
            cell.fixedBorders[p.side] = 0
            cell.borders[p.side] = 0
          } else {
            cell.fixedBorders[p.side] = 1
            cell.borders[p.side] = 1
            cell.edgeCrosses[p.side] = false
          }
        }
      }
      return newGrid
    })
  }, [setGridWithUndo])

  const toggleEdgeCross = useCallback((edge: EdgeDescriptor, forceValue?: boolean) => {
    setGridWithUndo(prev => {
      const rows = prev.length
      const cols = prev[0]?.length ?? 0
      const newGrid = cloneGrid(prev)
      const cell = prev[edge.row][edge.col]
      const val = forceValue != null ? forceValue : !cell.edgeCrosses[edge.side]

      // Build list of both cells sharing this edge
      const pairs: { row: number; col: number; side: 0 | 1 | 2 | 3 }[] = [edge]
      if (edge.side === 0 && edge.row > 0) pairs.push({ row: edge.row - 1, col: edge.col, side: 2 })
      if (edge.side === 1 && edge.col < cols - 1) pairs.push({ row: edge.row, col: edge.col + 1, side: 3 })
      if (edge.side === 2 && edge.row < rows - 1) pairs.push({ row: edge.row + 1, col: edge.col, side: 0 })
      if (edge.side === 3 && edge.col > 0) pairs.push({ row: edge.row, col: edge.col - 1, side: 1 })

      for (const p of pairs) {
        const c = newGrid[p.row][p.col]
        c.edgeCrosses[p.side] = val
        c.edgeDirections[p.side] = 0 // clear direction when toggling X directly
        // Remove user border when placing an X
        if (val && c.borders[p.side] > 0 && c.fixedBorders[p.side] === 0) {
          c.borders[p.side] = 0
        }
      }
      return newGrid
    })
  }, [setGridWithUndo])

  const cycleEdgeMark = useCallback((edge: EdgeDescriptor) => {
    setGridWithUndo(prev => {
      const rows = prev.length
      const cols = prev[0]?.length ?? 0
      const newGrid = cloneGrid(prev)
      const cell = prev[edge.row][edge.col]
      const hasCross = cell.edgeCrosses[edge.side]
      const dir = cell.edgeDirections[edge.side]

      let newCross = false
      let newDir = 0
      if (!hasCross && dir === 0) {
        // none → X
        newCross = true; newDir = 0
      } else if (hasCross) {
        // X → <
        newCross = false; newDir = 1
      } else if (dir === 1) {
        // < → >
        newCross = false; newDir = 2
      } else {
        // > → none
        newCross = false; newDir = 0
      }

      // Build list of both cells sharing this edge
      const pairs: { row: number; col: number; side: 0 | 1 | 2 | 3 }[] = [edge]
      if (edge.side === 0 && edge.row > 0) pairs.push({ row: edge.row - 1, col: edge.col, side: 2 })
      if (edge.side === 1 && edge.col < cols - 1) pairs.push({ row: edge.row, col: edge.col + 1, side: 3 })
      if (edge.side === 2 && edge.row < rows - 1) pairs.push({ row: edge.row + 1, col: edge.col, side: 0 })
      if (edge.side === 3 && edge.col > 0) pairs.push({ row: edge.row, col: edge.col - 1, side: 1 })

      for (const p of pairs) {
        const c = newGrid[p.row][p.col]
        c.edgeCrosses[p.side] = newCross
        c.edgeDirections[p.side] = newDir
        // Remove user border when placing an X
        if (newCross && c.borders[p.side] > 0 && c.fixedBorders[p.side] === 0) {
          c.borders[p.side] = 0
        }
      }
      return newGrid
    })
  }, [setGridWithUndo])

  const toggleLine = useCallback((pos: CellPosition, side: 0 | 1 | 2 | 3, value: boolean, withUndo?: boolean) => {
    const setter = withUndo ? setGridWithUndo : setGrid
    setter(prev => {
      const rows = prev.length
      const cols = prev[0]?.length ?? 0
      const cell = prev[pos.row][pos.col]
      // Prevent removing a fixed line in player mode
      if (!value && cell.fixedLines[side]) return prev
      const newGrid = cloneGrid(prev)
      newGrid[pos.row][pos.col].lines[side] = value
      // Set neighbor's matching side
      const OPPOSITE: Record<number, { dr: number; dc: number; nSide: 0 | 1 | 2 | 3 }> = {
        0: { dr: -1, dc: 0, nSide: 2 },
        1: { dr: 0, dc: 1, nSide: 3 },
        2: { dr: 1, dc: 0, nSide: 0 },
        3: { dr: 0, dc: -1, nSide: 1 },
      }
      const opp = OPPOSITE[side]
      const nr = pos.row + opp.dr, nc = pos.col + opp.dc
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        newGrid[nr][nc].lines[opp.nSide] = value
      }
      return newGrid
    })
  }, [setGrid, setGridWithUndo])

  const toggleFixedLine = useCallback((pos: CellPosition, side: 0 | 1 | 2 | 3, value: boolean, withUndo?: boolean) => {
    const setter = withUndo ? setGridWithUndo : setGrid
    setter(prev => {
      const rows = prev.length
      const cols = prev[0]?.length ?? 0
      const newGrid = cloneGrid(prev)
      newGrid[pos.row][pos.col].fixedLines[side] = value
      newGrid[pos.row][pos.col].lines[side] = value
      // Set neighbor's matching side
      const OPPOSITE: Record<number, { dr: number; dc: number; nSide: 0 | 1 | 2 | 3 }> = {
        0: { dr: -1, dc: 0, nSide: 2 },
        1: { dr: 0, dc: 1, nSide: 3 },
        2: { dr: 1, dc: 0, nSide: 0 },
        3: { dr: 0, dc: -1, nSide: 1 },
      }
      const opp = OPPOSITE[side]
      const nr = pos.row + opp.dr, nc = pos.col + opp.dc
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        newGrid[nr][nc].fixedLines[opp.nSide] = value
        newGrid[nr][nc].lines[opp.nSide] = value
      }
      return newGrid
    })
  }, [setGrid, setGridWithUndo])

  const resetGrid = useCallback((rows: number, cols: number) => {
    undoStack.current = []
    setGrid(createEmptyGrid(rows, cols))
    setSelection([])
  }, [])

  const makeEmptyCell = useCallback((): CellData => ({
    value: null, notes: [], fixedValue: null, fixedColor: null,
    borders: [0,0,0,0], fixedBorders: [0,0,0,0], color: null, labels: {},
    crossed: false, mark: null, fixedMark: null,
    fixedEdgeMarks: [null,null,null,null], fixedVertexMarks: [null,null,null,null],
    edgeCrosses: [false,false,false,false], edgeDirections: [0,0,0,0], lines: [false,false,false,false], fixedLines: [false,false,false,false], selected: false, image: null,
    edgeImages: [null,null,null,null],
    fixedTexture: null,
  }), [])

  const addRow = useCallback((side: 'top' | 'bottom') => {
    setGridWithUndo(prev => {
      const cols = prev[0]?.length ?? 0
      const newRow = Array.from({ length: cols }, makeEmptyCell)
      return side === 'top' ? [newRow, ...prev] : [...prev, newRow]
    })
  }, [setGridWithUndo, makeEmptyCell])

  const addCol = useCallback((side: 'left' | 'right') => {
    setGridWithUndo(prev => prev.map(row =>
      side === 'left' ? [makeEmptyCell(), ...row] : [...row, makeEmptyCell()]
    ))
  }, [setGridWithUndo, makeEmptyCell])

  const removeRow = useCallback((side: 'top' | 'bottom') => {
    setGridWithUndo(prev => {
      if (prev.length <= 1) return prev
      return side === 'top' ? prev.slice(1) : prev.slice(0, -1)
    })
  }, [setGridWithUndo])

  const removeCol = useCallback((side: 'left' | 'right') => {
    setGridWithUndo(prev => {
      if ((prev[0]?.length ?? 0) <= 1) return prev
      return prev.map(row => side === 'left' ? row.slice(1) : row.slice(0, -1))
    })
  }, [setGridWithUndo])

  return {
    grid,
    setGrid,
    setGridWithUndo,
    selection,
    setSelection,
    inputMode,
    setInputMode,
    activeColor,
    setActiveColor,
    activeMark,
    setActiveMark,
    clearSelection,
    commitSelection,
    onDragChange,
    applyValue,
    applyValueToCells,
    applyColor,
    eraseColor,
    applyFixedValue,
    applyFixedColor,
    addNote,
    setNoteOnCells,
    applyLabel,
    removeLabel,
    toggleCross,
    toggleMark,
    eraseMark,
    toggleFixedMark,
    applyFixedTexture,
    removeFixedTexture,
    activeTexture,
    setActiveTexture,
    applyImage,
    removeImage,
    setEdgeImage,
    clearValues,
    applyBorders,
    commitEdges,
    commitFixedEdges,
    toggleEdgeCross,
    cycleEdgeMark,
    toggleLine,
    toggleFixedLine,
    resetGrid,
    addRow,
    addCol,
    removeRow,
    removeCol,
    setAutoCrossRules,
    setUniqueValues,
    setPuzzleType,
    setIsEditor,
    undo,
    redo,
    undoStackLength: () => undoStack.current.length,
    gridRef,
  }
}
