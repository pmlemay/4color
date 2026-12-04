import { InputMode, MarkShape } from '../../types'
import './InputPanel.css'

const MARK_SHAPES: MarkShape[] = ['circle', 'square', 'triangle', 'diamond', 'pentagon', 'hexagon', 'star', 'dot', 'bigcircle', 'bigcirclefilled', 'dashV', 'dashH']
const MARK_LABELS: Record<string, string> = {
  circle: '\u25CB', square: '\u25A1', triangle: '\u25B3',
  diamond: '\u25C7', pentagon: '\u2B20', hexagon: '\u2B21',
  star: '\u2605', dot: '\u25CF',
  bigcircle: '\u25EF', bigcirclefilled: '\u2B24',
  dashV: '\u2506', dashH: '\u2504',
}

interface InputPanelProps {
  inputMode: InputMode
  onInputModeChange: (mode: InputMode) => void
  onValueInput: (val: string) => void
  onNoteInput: (val: string) => void
  valueSet: string[]
  onColorSelect?: (colorIndex: string) => void
  onColorErase?: () => void
  activeColor?: string | null
  onActiveColorChange?: (color: string | null) => void
  activeMark?: MarkShape | null
  onActiveMarkChange?: (mark: MarkShape | null) => void
  onMarkSelect?: (shape: MarkShape) => void
  onMarkErase?: () => void
  onUndo: () => void
  onRedo: () => void
  onErase: () => void
  onSubmit?: () => void
  puzzleType?: string
  puzzleHasClickActions?: boolean
  highlightedNote?: string | null
  onHighlightedNoteChange?: (note: string | null) => void
  selectionCount?: number
  clearSelection?: () => void
  isMurdoku?: boolean
  /** Mode a selected mode button returns to when tapped again. */
  defaultMode?: InputMode
}

const PLAYER_MODES: { mode: InputMode; label: string; icon: string }[] = [
  { mode: 'normal', label: 'Normal', icon: '✏' },
  { mode: 'note', label: 'Note', icon: '📝' },
  { mode: 'color', label: 'Color', icon: '🎨' },
  { mode: 'cross', label: 'Cross', icon: '✕' },
  { mode: 'border', label: 'Border', icon: '▢' },
  { mode: 'edge', label: 'Edge', icon: '⊟' },
  { mode: 'mark', label: 'Mark', icon: '◯' },
  { mode: 'line', label: 'Line', icon: '━' },
]

// Murdoku plays in notes by default, so Note leads.
const MURDOKU_PLAYER_MODES = [
  ...PLAYER_MODES.filter(m => m.mode === 'note'),
  ...PLAYER_MODES.filter(m => m.mode !== 'note'),
]

export function InputPanel({
  inputMode,
  onInputModeChange,
  onValueInput,
  onNoteInput,
  valueSet,
  onColorSelect,
  onColorErase,
  activeColor = null,
  onActiveColorChange,
  activeMark = null,
  onActiveMarkChange,
  onMarkSelect,
  onMarkErase,
  onUndo,
  onRedo,
  onErase,
  onSubmit,
  puzzleType,
  puzzleHasClickActions = false,
  highlightedNote = null,
  onHighlightedNoteChange,
  selectionCount = 0,
  clearSelection,
  isMurdoku = false,
  defaultMode = 'normal',
}: InputPanelProps) {
  const isNoteMode = inputMode === 'note'
  const isColorMode = inputMode === 'color'
  const isMarkMode = inputMode === 'mark'

  const handleValueTap = (val: string) => {
    if (isMurdoku) {
      if (selectionCount === 0 && highlightedNote === val) {
        onHighlightedNoteChange?.(null)
      } else if (isNoteMode || selectionCount > 1) {
        if (selectionCount > 0) onNoteInput(val)
        clearSelection?.()
        onHighlightedNoteChange?.(val)
      } else if (selectionCount === 1) {
        onValueInput(val)
        clearSelection?.()
        onHighlightedNoteChange?.(val)
      } else {
        onHighlightedNoteChange?.(val)
      }
    } else if (isNoteMode) {
      onNoteInput(val)
    } else {
      onValueInput(val)
    }
  }

  return (
    <div className="input-panel" onMouseDown={e => e.preventDefault()}>
      {/* Row 1: Mode tabs */}
      <div className="ip-modes">
        {puzzleHasClickActions && (
          <button
            className={`ip-mode-btn ${inputMode === 'suggested' ? 'selected' : ''}`}
            onClick={() => onInputModeChange(inputMode === 'suggested' ? 'normal' : 'suggested')}
          >
            <span className="ip-mode-icon">&#x2728;</span>
            <span className="ip-mode-label">Suggested</span>
          </button>
        )}
        {(isMurdoku ? MURDOKU_PLAYER_MODES : PLAYER_MODES).map(m => (
          <button
            key={m.mode}
            className={`ip-mode-btn ${inputMode === m.mode ? 'selected' : ''}`}
            onClick={() => onInputModeChange(inputMode === m.mode ? defaultMode : m.mode)}
          >
            <span className="ip-mode-icon">{m.icon}</span>
            <span className="ip-mode-label">{m.label}</span>
          </button>
        ))}
      </div>

      {/* Row 2: Context-sensitive buttons */}
      <div className="ip-context">
        {/* Values (normal + note mode) */}
        {(inputMode === 'normal' || isNoteMode) && (
          <div className="ip-values">
            {valueSet.map(v => (
              <button key={v} className={`ip-val-btn${isMurdoku && highlightedNote === v ? ' ip-val-highlighted' : ''}`} onClick={() => handleValueTap(v)}>
                {v}
              </button>
            ))}
          </div>
        )}

        {/* Color swatches */}
        {isColorMode && (
          <div className="ip-colors">
            <button
              className={`ip-color-swatch color-erase ${activeColor === '0' ? 'active-color' : ''}`}
              onClick={() => {
                if (activeColor === '0') {
                  onActiveColorChange?.(null)
                } else {
                  onActiveColorChange?.('0')
                  onColorErase?.()
                }
              }}
            >
              ✕
            </button>
            {Array.from({ length: 9 }, (_, i) => i + 1).map(i => (
              <button
                key={i}
                className={`ip-color-swatch color${i} ${activeColor === String(i) ? 'active-color' : ''}`}
                onClick={() => {
                  const c = String(i)
                  if (activeColor === c) {
                    onActiveColorChange?.(null)
                  } else {
                    onActiveColorChange?.(c)
                    onColorSelect?.(c)
                  }
                }}
              >
                {i}
              </button>
            ))}
          </div>
        )}

        {/* Mark shapes */}
        {isMarkMode && (
          <div className="ip-marks">
            <button
              className={`ip-mark-swatch ${activeMark === null ? 'active-mark' : ''}`}
              onClick={() => { onMarkErase?.(); onActiveMarkChange?.(null) }}
            >
              ✕
            </button>
            {MARK_SHAPES.map(shape => (
              <button
                key={shape}
                className={`ip-mark-swatch ${activeMark === shape ? 'active-mark' : ''}`}
                onClick={() => {
                  if (activeMark === shape) {
                    onActiveMarkChange?.(null)
                  } else {
                    onActiveMarkChange?.(shape)
                    onMarkSelect?.(shape)
                  }
                }}
              >
                {MARK_LABELS[shape]}
              </button>
            ))}
          </div>
        )}

        {/* Suggested mode hint */}
        {inputMode === 'suggested' && puzzleType === 'nurikabe' && (
          <div className="ip-hint">Tap: black &rarr; dot &rarr; clear</div>
        )}
        {inputMode === 'suggested' && puzzleType === 'heyawake' && (
          <div className="ip-hint">Tap: black &rarr; green &rarr; clear</div>
        )}
        {inputMode === 'suggested' && puzzleType === 'starbattle' && (
          <div className="ip-hint">Tap: star &rarr; X &rarr; clear</div>
        )}
        {inputMode === 'suggested' && puzzleType === 'slalom' && (
          <div className="ip-hint">Drag between cells to draw lines</div>
        )}
        {inputMode === 'suggested' && puzzleType === 'icebarn' && (
          <div className="ip-hint">Drag between cells to draw lines</div>
        )}
        {inputMode === 'suggested' && puzzleType === 'icewalk' && (
          <div className="ip-hint">Drag between cells to draw lines</div>
        )}
        {inputMode === 'suggested' && puzzleType === 'yajilin' && (
          <div className="ip-hint">Drag between cells to draw lines. Tap center for black.</div>
        )}
        {inputMode === 'suggested' && puzzleType === 'cave' && (
          <div className="ip-hint">Tap: black &rarr; green &rarr; clear</div>
        )}
        {inputMode === 'suggested' && puzzleType === 'cocktaillamp' && (
          <div className="ip-hint">Tap: black &rarr; green &rarr; clear</div>
        )}
        {inputMode === 'suggested' && puzzleType === 'lits' && (
          <div className="ip-hint">Tap: black &rarr; dot &rarr; clear</div>
        )}
        {inputMode === 'suggested' && puzzleType === 'archipelago' && (
          <div className="ip-hint">Tap: black &rarr; green &rarr; clear</div>
        )}
        {inputMode === 'suggested' && puzzleType === 'ero-regions' && (
          <div className="ip-hint">Drag edges to draw borders</div>
        )}

        {/* Border, edge and cross modes: no extra context buttons, just the mode is enough */}
        {(inputMode === 'cross' || inputMode === 'border' || inputMode === 'edge' || inputMode === 'line') && (
          <div className="ip-hint">
            {inputMode === 'cross' ? 'Tap/drag cells to toggle X marks' : inputMode === 'edge' ? 'Drag edges to toggle individual borders' : inputMode === 'line' ? 'Drag between cells to draw lines. Tap edges for X.' : 'Drag between cells to create borders'}
          </div>
        )}
      </div>

      {/* Row 3: Actions */}
      <div className="ip-actions">
        <button className="ip-action-btn" onClick={onErase} title="Erase">⌫</button>
        <button className="ip-action-btn" onClick={onUndo} title="Undo">↩</button>
        <button className="ip-action-btn" onClick={onRedo} title="Redo">↪</button>
        {onSubmit && (
          <button className="ip-submit-btn" onClick={onSubmit}>Submit</button>
        )}
      </div>
    </div>
  )
}
