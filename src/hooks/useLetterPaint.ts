import { useCallback, useEffect, useRef, useState } from 'react'
import { CellData, CellPosition } from '../types'

/** How long a press must be held to place the letter instead of noting it. */
export const LONG_PRESS_MS = 1000

/** The ring waits this long before showing, so a plain tap doesn't flash it; it sweeps for the rest. */
export const LONG_PRESS_RING_DELAY_MS = 200

/** A held cell whose ring is showing, with the letter it will place, or remove when already placed there. */
export interface LongPress extends CellPosition {
  letter: string
  erase: boolean
}

interface LetterPaintGrid {
  gridRef: React.MutableRefObject<CellData[][]>
  setGrid: (updater: (prev: CellData[][]) => CellData[][]) => void
  setNoteOnCells: (cells: CellPosition[], value: string, present: boolean, withUndo: boolean) => void
  applyValueToCells: (cells: CellPosition[], value: string, withUndo?: boolean) => void
}

interface Stroke {
  letter: string
  addNote: boolean
  visited: Set<string>
  /** The pressed cell's notes before the stroke, restored when the press turns into a placement. */
  pressedNotes: string[]
  placed: boolean
}

/**
 * Murdoku with a letter picked: a stroke over the grid notes that letter in every cell it
 * crosses (the first cell decides add or remove), and holding still on one cell places it,
 * or removes it from the cell already holding it.
 */
export function useLetterPaint(grid: LetterPaintGrid, letter: string | null) {
  const [longPress, setLongPress] = useState<LongPress | null>(null)
  const stroke = useRef<Stroke | null>(null)
  const ringTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const placeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cancelPress = useCallback(() => {
    if (ringTimer.current) clearTimeout(ringTimer.current)
    if (placeTimer.current) clearTimeout(placeTimer.current)
    ringTimer.current = null
    placeTimer.current = null
    setLongPress(null)
  }, [])

  useEffect(() => cancelPress, [cancelPress])

  const place = useCallback((pos: CellPosition) => {
    placeTimer.current = null
    setLongPress(null)
    const current = stroke.current
    if (!current) return
    current.placed = true
    // The press already pushed the undo snapshot, so one undo takes back the placement
    // and every note or earlier placement it cleared.
    grid.setGrid(prev => prev.map((row, r) => r !== pos.row ? row : row.map((cell, c) =>
      c !== pos.col ? cell : { ...cell, notes: current.pressedNotes })))
    grid.applyValueToCells([pos], current.letter, false)
  }, [grid])

  const paintStroke = useCallback((sel: CellPosition[]) => {
    if (sel.length === 0) return
    if (!stroke.current) {
      if (!letter) return
      const first = sel[0]
      const cell = grid.gridRef.current[first.row][first.col]
      const started: Stroke = {
        letter,
        addNote: !cell.notes.includes(letter),
        visited: new Set([`${first.row},${first.col}`]),
        pressedNotes: cell.notes,
        placed: false,
      }
      stroke.current = started
      grid.setNoteOnCells([first], letter, started.addNote, true)
      if (!cell.crossed && !cell.fixedValue) {
        ringTimer.current = setTimeout(() => {
          ringTimer.current = null
          setLongPress({ ...first, letter: started.letter, erase: cell.value === started.letter })
        }, LONG_PRESS_RING_DELAY_MS)
        placeTimer.current = setTimeout(() => place(first), LONG_PRESS_MS)
      }
    }
    const current = stroke.current
    if (current.placed) return
    const fresh = sel.filter(p => !current.visited.has(`${p.row},${p.col}`))
    if (fresh.length === 0) return
    cancelPress()
    for (const p of fresh) current.visited.add(`${p.row},${p.col}`)
    grid.setNoteOnCells(fresh, current.letter, current.addNote, false)
  }, [grid, letter, place, cancelPress])

  const endStroke = useCallback(() => {
    cancelPress()
    stroke.current = null
  }, [cancelPress])

  return { longPress, paintStroke, endStroke }
}
