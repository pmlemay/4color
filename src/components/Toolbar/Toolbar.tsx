import { useState, useEffect, useCallback } from 'react'
import { InputMode, LabelAlign, MarkShape, CellPosition, CellLabel, CellLabels, FogGroup, FogTrigger, CellTexture, TextureType, FixedTheme } from '../../types'
import { TEXTURE_TYPES, TEXTURE_LABELS, getTextureColors, getTextureVariants } from '../../utils/textures'
import { IconBrowser } from './IconBrowser'
import './Toolbar.css'

const PLAYER_MODES: { mode: InputMode; label: string }[] = [
  { mode: 'normal', label: 'Normal' },
  { mode: 'note', label: 'Note (Shift+Key)' },
  { mode: 'color', label: 'Color' },
  { mode: 'cross', label: 'X Cross' },
  { mode: 'border', label: 'Border' },
  { mode: 'edge', label: 'Edge' },
  { mode: 'mark', label: 'Marks' },
  { mode: 'line', label: 'Line' },
]

// Murdoku plays in notes by default, so Note leads.
const MURDOKU_PLAYER_MODES = [
  ...PLAYER_MODES.filter(m => m.mode === 'note'),
  ...PLAYER_MODES.filter(m => m.mode !== 'note'),
]

const MARK_SHAPES: MarkShape[] = ['circle', 'square', 'triangle', 'diamond', 'pentagon', 'hexagon', 'star', 'dot', 'bigcircle', 'bigcirclefilled', 'dashV', 'dashH', 'arrowLeft', 'arrowDown', 'arrowRight', 'arrowUp']
const MARK_LABELS: Record<MarkShape, string> = {
  circle: '\u25CB', square: '\u25A1', triangle: '\u25B3',
  diamond: '\u25C7', pentagon: '\u2B20', hexagon: '\u2B21',
  star: '\u2605', dot: '\u25CF',
  bigcircle: '\u25EF', bigcirclefilled: '\u2B24',
  dashV: '\u2506', dashH: '\u2504',
  arrowLeft: '\u2190', arrowDown: '\u2193', arrowRight: '\u2192', arrowUp: '\u2191',
}

const EDITOR_MODES: { mode: InputMode; label: string }[] = [
  { mode: 'fixed', label: 'Fixed Normal (Ctrl+N)' },
  { mode: 'fixedDouble', label: 'Fixed 2-Digit (Ctrl+D)' },
  { mode: 'fixedColor', label: 'Fixed Color (Ctrl+Shift+C)' },
  { mode: 'fixedBorder', label: 'Fixed Border (Ctrl+B)' },
  { mode: 'fixedEdge', label: 'Fixed Edge (Ctrl+E)' },
  { mode: 'fixedMark', label: 'Fixed Mark (Ctrl+M)' },
  { mode: 'label', label: 'Label (Ctrl+L)' },
  { mode: 'fixedTexture', label: 'Texture (Ctrl+T)' },
  { mode: 'fixedLine', label: 'Fixed Line' },
]

/**
 * Pale map-tile fills for backgrounds (streets, water, grass, floors).
 * Editor-only — they are never offered in the player's own color palette,
 * and they have no keyboard shortcut since 0-9 are taken by the vivid colors.
 */
/**
 * Label font sizes in px. 11 is the CSS default and is stored as `undefined`,
 * so labels made before this option existed keep rendering unchanged.
 */
const LABEL_SIZES = [11, 13, 15, 18, 21, 24, 28, 32, 40]
const CSS_LABEL_SIZE = 11
const NEW_LABEL_SIZE = 18

const PALE_COLORS: { id: string; label: string }[] = [
  { id: 'cream', label: 'Cream' },
  { id: 'sand', label: 'Sand' },
  { id: 'stone', label: 'Stone' },
  { id: 'slate', label: 'Slate' },
  { id: 'sky', label: 'Sky' },
  { id: 'ice', label: 'Ice' },
  { id: 'lilac', label: 'Lilac' },
  { id: 'moss', label: 'Moss' },
]

interface ToolbarProps {
  inputMode: InputMode
  onInputModeChange: (mode: InputMode) => void
  onColorSelect?: (colorIndex: string) => void
  onColorErase?: () => void
  activeColor?: string | null
  onActiveColorChange?: (color: string | null) => void
  onLabelApply?: (align: LabelAlign, label: CellLabel) => void
  onLabelRemove?: (align: LabelAlign) => void
  selectedCellLabels?: CellLabels | null
  onUndo: () => void
  onRedo: () => void
  onErase: () => void
  isEditor?: boolean
  fixedTheme?: FixedTheme
  onFixedThemeChange?: (theme: FixedTheme | undefined) => void
  imageLibrary?: string[]
  /** Data URIs currently in the shared default bucket, shown with a filled star. */
  defaultImages?: string[]
  /** Omitted outside dev — the star only renders when this is provided. */
  onToggleDefaultImage?: (image: string) => void
  selectedImageIndex?: number | null
  onImageSelect?: (index: number | null) => void
  onImageApply?: () => void
  onImageRemove?: () => void
  onImageImport?: () => void
  edgeImageMode?: boolean
  onEdgeImageModeToggle?: () => void
  /** Mode a selected mode button returns to when clicked again. */
  defaultMode?: InputMode
  activeMark?: MarkShape | null
  onActiveMarkChange?: (mark: MarkShape | null) => void
  onMarkSelect?: (shape: MarkShape) => void
  onMarkErase?: () => void
  onIconAdd?: (base64: string) => void
  onSubmit?: () => void
  puzzleType?: string
  clickActionLeft?: string
  clickActionRight?: string
  onClickActionLeftChange?: (action: string) => void
  onClickActionRightChange?: (action: string) => void
  puzzleHasClickActions?: boolean
  valueSet?: string[]
  onValueInput?: (val: string) => void
  onNoteInput?: (val: string) => void
  highlightedNote?: string | null
  onHighlightedNoteChange?: (note: string | null) => void
  puzzleTags?: string[]
  clearSelection?: () => void
  fogGroups?: FogGroup[]
  fogEditStep?: 'idle' | 'pickFogCells' | 'pickTriggerCells' | 'pickTrigger'
  fogPendingTriggers?: FogTrigger[]
  fogPendingCellCount?: number
  fogPendingTriggerCells?: CellPosition[]
  fogEditingGroupId?: string | null
  selectionCount?: number
  onFogGroupAdd?: () => void
  onFogGroupDelete?: (id: string) => void
  onFogGroupSelect?: (id: string) => void
  onFogGroupEdit?: (id: string) => void
  onFogConfirmCells?: () => void
  onFogSelectTriggerCells?: () => void
  onFogConfirmTriggerCells?: () => void
  onFogAddTrigger?: (trigger: FogTrigger) => void
  onFogRemoveTrigger?: (index: number) => void
  onFogHighlightTrigger?: (trigger: FogTrigger) => void
  onFogEditTrigger?: (index: number) => void
  onFogTriggerMatchModeChange?: (index: number, mode: 'all' | 'any') => void
  onFogTriggerNegateChange?: (index: number, negate: boolean) => void
  onFogTriggerGroupModeChange?: (mode: 'all' | 'any') => void
  fogPendingTriggerMode?: 'all' | 'any'
  onFogFinishGroup?: () => void
  onFogReSelectFogCells?: () => void
  onFogCancel?: () => void
  activeTexture?: CellTexture | null
  onActiveTextureChange?: (tex: CellTexture | null) => void
  onTextureApply?: (tex: CellTexture) => void
  onTextureRemove?: () => void
}

export function Toolbar({
  inputMode,
  onInputModeChange,
  onColorSelect,
  onColorErase,
  activeColor = null,
  onActiveColorChange,
  onLabelApply,
  onLabelRemove,
  selectedCellLabels,
  onUndo,
  onRedo,
  onErase,
  isEditor = false,
  fixedTheme,
  onFixedThemeChange,
  imageLibrary = [],
  defaultImages = [],
  onToggleDefaultImage,
  selectedImageIndex = null,
  onImageSelect,
  onImageApply,
  onImageRemove,
  onImageImport,
  edgeImageMode = false,
  onEdgeImageModeToggle,
  defaultMode = 'normal',
  activeMark = null,
  onActiveMarkChange,
  onMarkSelect,
  onMarkErase,
  onIconAdd,
  onSubmit,
  puzzleType,
  clickActionLeft,
  clickActionRight,
  onClickActionLeftChange,
  onClickActionRightChange,
  puzzleHasClickActions = false,
  valueSet,
  onValueInput,
  onNoteInput,
  highlightedNote = null,
  onHighlightedNoteChange,
  puzzleTags,
  clearSelection,
  fogGroups,
  fogEditStep,
  fogPendingTriggers,
  fogPendingCellCount,
  fogPendingTriggerCells,
  fogEditingGroupId,
  selectionCount,
  onFogGroupAdd,
  onFogGroupDelete,
  onFogGroupSelect,
  onFogGroupEdit,
  onFogConfirmCells,
  onFogSelectTriggerCells,
  onFogConfirmTriggerCells,
  onFogAddTrigger,
  onFogRemoveTrigger,
  onFogHighlightTrigger,
  onFogEditTrigger,
  onFogTriggerMatchModeChange,
  onFogTriggerNegateChange,
  onFogTriggerGroupModeChange,
  fogPendingTriggerMode,
  onFogFinishGroup,
  onFogReSelectFogCells,
  onFogCancel,
  activeTexture = null,
  onActiveTextureChange,
  onTextureApply,
  onTextureRemove,
}: ToolbarProps) {
  const showPalette = inputMode === 'color' || inputMode === 'fixedColor'
  const showLabel = inputMode === 'label'
  const isMurdoku = puzzleTags?.includes('Murdoku') ?? false

  const [labelText, setLabelText] = useState('')
  const [labelAlign, setLabelAlign] = useState<LabelAlign>('top')
  const [labelFogMode, setLabelFogMode] = useState<'hidden' | 'always' | string>('hidden') // 'hidden' | 'always' | fog group id
  const [labelBold, setLabelBold] = useState(false)
  const [labelBadge, setLabelBadge] = useState(false)
  const [labelSize, setLabelSize] = useState(NEW_LABEL_SIZE)

  const loadLabelFields = useCallback((lbl: CellLabel | null | undefined) => {
    setLabelText(lbl?.text || '')
    if (lbl?.revealWithFog) setLabelFogMode(lbl.revealWithFog)
    else if (lbl?.showThroughFog) setLabelFogMode('always')
    else setLabelFogMode('hidden')
    // Bold, badge and size stick between labels so a run of new ones stays consistent —
    // only an existing label overrides them, with its own styling.
    if (lbl?.text) {
      setLabelBold(lbl.bold ?? false)
      setLabelBadge(lbl.badge ?? false)
      setLabelSize(lbl.size ?? CSS_LABEL_SIZE)
    }
  }, [])

  // Populate label fields from selected cell's existing label
  useEffect(() => {
    if (!showLabel || !selectedCellLabels) return
    // Find the first non-empty label to populate from
    for (const align of ['top', 'middle', 'bottom'] as LabelAlign[]) {
      const lbl = selectedCellLabels[align]
      if (lbl?.text) {
        setLabelAlign(align)
        loadLabelFields(lbl)
        return
      }
    }
    // No label found — clear fields
    loadLabelFields(null)
  }, [showLabel, selectedCellLabels, loadLabelFields])

  const renderModeBtn = (m: { mode: InputMode; label: string }) => (
    <button
      key={m.mode}
      className={`tb-btn ${inputMode === m.mode ? 'selected' : ''}`}
      onClick={() => onInputModeChange(inputMode === m.mode ? defaultMode : m.mode)}
    >
      {m.label}
    </button>
  )

  return (
    <div className="toolbar">
      <div className="tb-hint tb-hint-sticky">
        {inputMode === 'fixed' && 'Type any key for fixed clue.'}
        {inputMode === 'fixedDouble' && 'Type two digits for a 2-digit fixed clue.'}
        {inputMode === 'fixedColor' && (activeColor !== null ? 'Drag to paint. Click swatch again to deselect.' : 'Press 0-9 or click swatch. Click to lock color for drag painting.')}
        {inputMode === 'fixedMark' && (activeMark !== null ? 'Click cell center, edge, or corner to place/remove mark.' : 'Select a shape, then click cell center, edge, or corner.')}
        {inputMode === 'label' && 'Enter text, pick alignment, Apply.'}
        {inputMode === 'suggested' && puzzleType === 'nurikabe' && (<><div>Left-click: toggle black. Right-click: toggle dot</div><div>Touch: black &rarr; dot &rarr; clear</div></>)}
        {inputMode === 'suggested' && puzzleType === 'heyawake' && (<><div>Left-click: toggle black. Right-click: toggle green</div><div>Touch: black &rarr; green &rarr; clear</div></>)}
        {inputMode === 'suggested' && puzzleType === 'starbattle' && (<><div>Left-click: toggle star. Right-click: toggle X</div><div>Touch: star &rarr; X &rarr; clear</div></>)}
        {inputMode === 'suggested' && puzzleType === 'slalom' && (<><div>Left-click: draw lines. Right-click: toggle X</div><div>Touch: drag between cells to draw lines</div></>)}
        {inputMode === 'suggested' && puzzleType === 'icebarn' && (<><div>Left-click: draw lines. Right-click: toggle X</div><div>Touch: drag between cells to draw lines</div></>)}
        {inputMode === 'suggested' && puzzleType === 'yajilin' && (<><div>Left-click: draw lines (click center for black). Right-click: toggle X (click center for dot)</div><div>Touch: drag between cells to draw lines</div></>)}
        {inputMode === 'suggested' && puzzleType === 'cave' && (<><div>Left-click: toggle black. Right-click: toggle green</div><div>Touch: black &rarr; green &rarr; clear</div></>)}
        {inputMode === 'suggested' && puzzleType === 'cocktaillamp' && (<><div>Left-click: toggle black. Right-click: toggle green</div><div>Touch: black &rarr; green &rarr; clear</div></>)}
        {inputMode === 'suggested' && puzzleType === 'lits' && (<><div>Left-click: toggle black. Right-click: toggle dot</div><div>Touch: black &rarr; dot &rarr; clear</div></>)}
        {inputMode === 'suggested' && puzzleType === 'archipelago' && (<><div>Left-click: toggle black. Right-click: toggle green</div><div>Touch: black &rarr; green &rarr; clear</div></>)}
        {inputMode === 'suggested' && puzzleType === 'ero-regions' && (<><div>Click/drag edges to draw borders. Right-click: toggle X</div><div>Touch: drag edges to draw borders</div></>)}
        {inputMode === 'suggested' && !puzzleType && (clickActionLeft ? 'Custom click actions configured.' : 'Select click actions below.')}
        {inputMode === 'normal' && !isMurdoku && 'Type any key to set value. Same key to remove.'}
        {(inputMode === 'normal' || inputMode === 'note') && isMurdoku && 'Pick a suspect (click or type its letter), then click/drag cells to note it. Hold a cell 1 s to place it, or to remove it if it is already there.'}
        {inputMode === 'color' && (activeColor !== null ? 'Drag to paint. Click swatch again to deselect.' : 'Press 0-9 or click swatch. Click to lock color for drag painting.')}
        {inputMode === 'note' && !isMurdoku && 'Type to add/remove notes (max 9).'}
        {inputMode === 'cross' && 'Click/drag to toggle X marks.'}
        {inputMode === 'border' && 'Drag to create/remove borders.'}
        {inputMode === 'edge' && 'Click/drag edges to toggle individual borders.'}
        {inputMode === 'fixedTexture' && (activeTexture !== null ? 'Drag to paint texture. Click swatch again to deselect.' : 'Select a texture type and variant.')}
        {inputMode === 'mark' && (activeMark !== null ? 'Drag to paint mark. Click swatch again to deselect.' : 'Press 1-6 or click swatch to select shape.')}
        {inputMode === 'line' && 'Drag between cells to draw lines. Click edges to toggle X. Right-click edges for X only.'}
        {inputMode === 'edgeImage' && (<><div>Click or drag edges to place the image.</div><div>Click again or right-click to remove.</div></>)}
      </div>

      <div className="tb-section">
        <div className="tb-section-title">Input Mode</div>
        {/* The puzzle's own suggested actions lead; a custom setup is a last resort, so it trails. */}
        {puzzleHasClickActions && renderModeBtn({ mode: 'suggested', label: 'Suggested' })}
        {(isMurdoku ? MURDOKU_PLAYER_MODES : PLAYER_MODES).map(renderModeBtn)}
        {!puzzleHasClickActions && renderModeBtn({ mode: 'suggested', label: 'Custom' })}
      </div>

      {(inputMode === 'normal' || inputMode === 'note') && puzzleTags?.includes('Murdoku') && valueSet && valueSet.length > 0 && (
        <div className="tb-section">
          <div className="tb-section-title">Suspects</div>
          <div className="tb-values">
            {valueSet.map(v => (
              <button
                key={v}
                className={`tb-val-btn${highlightedNote === v ? ' tb-val-highlighted' : ''}`}
                onClick={() => {
                  const sel = selectionCount ?? 0
                  if (sel === 0 && highlightedNote === v) {
                    onHighlightedNoteChange?.(null)
                  } else if (inputMode === 'note' || sel > 1) {
                    if (sel > 0) onNoteInput?.(v)
                    clearSelection?.()
                    onHighlightedNoteChange?.(v)
                  } else if (sel === 1) {
                    onValueInput?.(v)
                    clearSelection?.()
                    onHighlightedNoteChange?.(v)
                  } else {
                    onHighlightedNoteChange?.(v)
                  }
                }}
                onMouseDown={e => e.preventDefault()}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      )}

      {inputMode === 'suggested' && !puzzleHasClickActions && (onClickActionLeftChange || onClickActionRightChange) && (
        <div className="tb-section">
          <div className="tb-section-title">Click Actions</div>
          <div className="tb-click-actions">
            <label className="tb-click-action-label">
              Left Click
              <select
                className="tb-click-action-select"
                value={clickActionLeft || ''}
                onChange={e => onClickActionLeftChange?.(e.target.value)}
              >
                <option value="">None</option>
                <optgroup label="Colors">
                  <option value="color:0">Gray</option>
                  <option value="color:1">Red</option>
                  <option value="color:2">Pink</option>
                  <option value="color:3">Orange</option>
                  <option value="color:4">Yellow</option>
                  <option value="color:5">Green</option>
                  <option value="color:6">Cyan</option>
                  <option value="color:7">Blue</option>
                  <option value="color:8">Purple</option>
                  <option value="color:9">Black</option>
                </optgroup>
                <optgroup label="Marks">
                  <option value="mark:circle">Circle</option>
                  <option value="mark:square">Square</option>
                  <option value="mark:triangle">Triangle</option>
                  <option value="mark:diamond">Diamond</option>
                  <option value="mark:pentagon">Pentagon</option>
                  <option value="mark:hexagon">Hexagon</option>
                  <option value="mark:star">Star</option>
                  <option value="mark:dot">Dot</option>
                  <option value="mark:bigcircle">Big Circle</option>
                  <option value="mark:bigcirclefilled">Big Circle Filled</option>
                  <option value="mark:dashV">Dash Vertical</option>
                  <option value="mark:dashH">Dash Horizontal</option>
                  <option value="mark:arrowLeft">Arrow Left</option>
                  <option value="mark:arrowDown">Arrow Down</option>
                  <option value="mark:arrowRight">Arrow Right</option>
                  <option value="mark:arrowUp">Arrow Up</option>
                </optgroup>
                <optgroup label="Other">
                  <option value="cross">Cross</option>
                </optgroup>
              </select>
            </label>
            <label className="tb-click-action-label">
              Right Click
              <select
                className="tb-click-action-select"
                value={clickActionRight || ''}
                onChange={e => onClickActionRightChange?.(e.target.value)}
              >
                <option value="">None</option>
                <optgroup label="Colors">
                  <option value="color:0">Gray</option>
                  <option value="color:1">Red</option>
                  <option value="color:2">Pink</option>
                  <option value="color:3">Orange</option>
                  <option value="color:4">Yellow</option>
                  <option value="color:5">Green</option>
                  <option value="color:6">Cyan</option>
                  <option value="color:7">Blue</option>
                  <option value="color:8">Purple</option>
                  <option value="color:9">Black</option>
                </optgroup>
                <optgroup label="Marks">
                  <option value="mark:circle">Circle</option>
                  <option value="mark:square">Square</option>
                  <option value="mark:triangle">Triangle</option>
                  <option value="mark:diamond">Diamond</option>
                  <option value="mark:pentagon">Pentagon</option>
                  <option value="mark:hexagon">Hexagon</option>
                  <option value="mark:star">Star</option>
                  <option value="mark:dot">Dot</option>
                  <option value="mark:bigcircle">Big Circle</option>
                  <option value="mark:bigcirclefilled">Big Circle Filled</option>
                  <option value="mark:dashV">Dash Vertical</option>
                  <option value="mark:dashH">Dash Horizontal</option>
                  <option value="mark:arrowLeft">Arrow Left</option>
                  <option value="mark:arrowDown">Arrow Down</option>
                  <option value="mark:arrowRight">Arrow Right</option>
                  <option value="mark:arrowUp">Arrow Up</option>
                </optgroup>
                <optgroup label="Other">
                  <option value="cross">Cross</option>
                </optgroup>
              </select>
            </label>
          </div>
        </div>
      )}

      {showPalette && (
        <div className="tb-section">
          <div className="tb-section-title">Colors</div>
          <div className="tb-palette">
            <button
              className={`palette-swatch color-erase ${activeColor === '0' ? 'active-color' : ''}`}
              onClick={() => {
                if (activeColor === '0') {
                  onActiveColorChange?.(null)
                } else {
                  onActiveColorChange?.('0')
                  onColorErase?.()
                }
              }}
              title={`No color (erase)${activeColor === '0' ? ' — drag to erase' : ''}`}
            >
              &#x2715;
            </button>
            {Array.from({ length: 9 }, (_, i) => i + 1).map(i => (
              <button
                key={i}
                className={`palette-swatch color${i} ${activeColor === String(i) ? 'active-color' : ''}`}
                onClick={() => {
                  const c = String(i)
                  if (activeColor === c) {
                    onActiveColorChange?.(null)
                  } else {
                    onActiveColorChange?.(c)
                    onColorSelect?.(c)
                  }
                }}
                title={`Color ${i}${activeColor === String(i) ? ' (active — drag to paint)' : ''}`}
              >
                {i}
              </button>
            ))}
          </div>
          {inputMode === 'fixedColor' && (
            <>
              <div className="tb-section-title tb-subsection-title">Pale (fixed only)</div>
              <div className="tb-palette">
                {PALE_COLORS.map(({ id, label }) => (
                  <button
                    key={id}
                    className={`palette-swatch palette-swatch-pale color${id} ${activeColor === id ? 'active-color' : ''}`}
                    onClick={() => {
                      if (activeColor === id) {
                        onActiveColorChange?.(null)
                      } else {
                        onActiveColorChange?.(id)
                        onColorSelect?.(id)
                      }
                    }}
                    title={`${label}${activeColor === id ? ' (active — drag to paint)' : ''}`}
                  />
                ))}
              </div>
            </>
          )}
          {activeColor !== null && (
            <button className="tb-btn" onClick={() => onActiveColorChange?.(null)}>Deselect Color</button>
          )}
        </div>
      )}

      {inputMode === 'mark' && (
        <div className="tb-section">
          <div className="tb-section-title">Shape</div>
          <div className="tb-mark-palette">
            <button
              className={`mark-swatch mark-erase ${activeMark === null ? 'active-mark' : ''}`}
              onClick={() => {
                onMarkErase?.()
                onActiveMarkChange?.(null)
              }}
              title="Erase mark"
            >
              &#x2715;
            </button>
            {MARK_SHAPES.map(shape => (
              <button
                key={shape}
                className={`mark-swatch ${activeMark === shape ? 'active-mark' : ''}`}
                onClick={() => {
                  if (activeMark === shape) {
                    onActiveMarkChange?.(null)
                  } else {
                    onActiveMarkChange?.(shape)
                    onMarkSelect?.(shape)
                  }
                }}
                title={shape}
              >
                {MARK_LABELS[shape]}
              </button>
            ))}
          </div>
          {activeMark !== null && (
            <button className="tb-btn" onClick={() => onActiveMarkChange?.(null)}>Deselect Shape</button>
          )}
        </div>
      )}

      <div className="tb-section">
        <div className="tb-section-title">Actions</div>
        <button className="tb-btn" onClick={onErase} title="Delete/Backspace">Erase (Del)</button>
        <button className="tb-btn" onClick={onUndo} title="Ctrl+Z">Undo (Ctrl+Z)</button>
        <button className="tb-btn" onClick={onRedo} title="Ctrl+Y">Redo (Ctrl+Y)</button>
      </div>

      {inputMode === 'fixedMark' && (
        <div className="tb-section">
          <div className="tb-section-title">Shape</div>
          <div className="tb-mark-palette">
            {MARK_SHAPES.map(shape => (
              <button
                key={shape}
                className={`mark-swatch ${activeMark === shape ? 'active-mark' : ''}`}
                onClick={() => {
                  if (activeMark === shape) {
                    onActiveMarkChange?.(null)
                  } else {
                    onActiveMarkChange?.(shape)
                  }
                }}
                title={shape}
              >
                {MARK_LABELS[shape]}
              </button>
            ))}
          </div>
          {activeMark !== null && (
            <button className="tb-btn" onClick={() => onActiveMarkChange?.(null)}>Deselect Shape</button>
          )}
        </div>
      )}

      {isEditor && (
        <div className="tb-section">
          <div className="tb-section-title">Editor</div>
          {onFixedThemeChange && (
            <div
              className="tb-row"
              title={fixedTheme
                ? `Everything on the grid always renders ${fixedTheme}. Click again to follow the viewer's theme.`
                : "The grid follows the viewer's theme. Pick one to pin it for every viewer."}
            >
              {(['light', 'dark'] as FixedTheme[]).map(option => (
                <button
                  key={option}
                  className={`tb-btn-sm ${fixedTheme === option ? 'selected' : ''}`}
                  onClick={() => onFixedThemeChange(fixedTheme === option ? undefined : option)}
                >
                  {option === 'light' ? '☀ Light' : '☾ Dark'}
                </button>
              ))}
            </div>
          )}
          {EDITOR_MODES.map(m => (
            <div key={m.mode}>
              {renderModeBtn(m)}
              {m.mode === 'label' && showLabel && (
                <div className="tb-label-fields">
                  <input
                    className="tb-input"
                    value={labelText}
                    onChange={e => setLabelText(e.target.value)}
                    placeholder="Label text..."
                  />
                  <div className="tb-row">
                    {(['top', 'middle', 'bottom'] as LabelAlign[]).map(align => (
                      <button
                        key={align}
                        className={`tb-btn-sm ${labelAlign === align ? 'selected' : ''}`}
                        onClick={() => {
                          setLabelAlign(align)
                          loadLabelFields(selectedCellLabels?.[align])
                        }}
                      >
                        {align.charAt(0).toUpperCase() + align.slice(1)}
                      </button>
                    ))}
                  </div>
                  <div className="tb-row">
                    <button
                      className={`tb-btn-sm ${labelBold ? 'selected' : ''}`}
                      onClick={() => setLabelBold(b => !b)}
                      title="Bold"
                      style={{ flex: '0 0 32px', fontWeight: 700 }}
                    >
                      B
                    </button>
                    <button
                      className={`tb-btn-sm ${labelBadge ? 'selected' : ''}`}
                      onClick={() => setLabelBadge(b => !b)}
                      title="Sign style: white pill with a dark outline"
                      style={{ flex: '0 0 44px' }}
                    >
                      Sign
                    </button>
                    <select
                      style={{ flex: 1, fontSize: 12 }}
                      value={labelSize}
                      onChange={e => setLabelSize(Number(e.target.value))}
                      title="Label size"
                    >
                      {LABEL_SIZES.map(size => (
                        <option key={size} value={size}>
                          {size === NEW_LABEL_SIZE ? `${size}px (default)` : `${size}px`}
                        </option>
                      ))}
                    </select>
                  </div>
                  {fogGroups && fogGroups.length > 0 && (
                    <label className="tb-row" style={{ fontSize: '0.85em', gap: 4, flexDirection: 'column', alignItems: 'flex-start' }}>
                      Fog visibility
                      <select
                        style={{ width: '100%', fontSize: 12 }}
                        value={labelFogMode}
                        onChange={e => setLabelFogMode(e.target.value)}
                      >
                        <option value="hidden">Hidden under fog</option>
                        <option value="always">Always show through fog</option>
                        {fogGroups.map((g, i) => (
                          <option key={g.id} value={g.id}>Reveal with Group {i + 1}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button
                    className="tb-btn"
                    onClick={() => {
                      if (labelText.trim()) {
                        onLabelApply?.(labelAlign, {
                          text: labelText.trim(),
                          showThroughFog: labelFogMode === 'always' ? true : undefined,
                          revealWithFog: labelFogMode !== 'hidden' && labelFogMode !== 'always' ? labelFogMode : undefined,
                          bold: labelBold || undefined,
                          badge: labelBadge || undefined,
                          size: labelSize === CSS_LABEL_SIZE ? undefined : labelSize,
                        })
                      }
                    }}
                  >
                    Apply
                  </button>
                  <button className="tb-btn" onClick={() => onLabelRemove?.(labelAlign)}>
                    Remove
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {isEditor && inputMode === 'fixedTexture' && (
        <div className="tb-section">
          <div className="tb-section-title">Textures</div>
          <button
            className={`tb-btn-sm ${activeTexture === null ? 'selected' : ''}`}
            onClick={() => {
              onActiveTextureChange?.(null)
              onTextureRemove?.()
            }}
            title="Remove texture"
          >
            &#x2715; Remove
          </button>
          {TEXTURE_TYPES.map(type => {
            const variants = getTextureVariants(type)
            return (
              <div key={type} style={{ marginTop: 4 }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 2 }}>{TEXTURE_LABELS[type]}</div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {variants.map((colors, vi) => {
                    const isActive = activeTexture?.type === type && activeTexture?.variant === vi
                    return (
                      <button
                        key={vi}
                        className={`texture-swatch ${isActive ? 'active-texture' : ''}`}
                        style={{ background: colors.bg, borderColor: isActive ? 'white' : 'var(--border)' }}
                        onClick={() => {
                          const tex: CellTexture = { type, variant: vi }
                          if (isActive) {
                            onActiveTextureChange?.(null)
                          } else {
                            onActiveTextureChange?.(tex)
                            onTextureApply?.(tex)
                          }
                        }}
                        title={`${TEXTURE_LABELS[type]} variant ${vi + 1}`}
                      />
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {isEditor && fogGroups !== undefined && (
        <FogSection
          fogGroups={fogGroups}
          fogEditStep={fogEditStep || 'idle'}
          fogPendingTriggers={fogPendingTriggers || []}
          fogPendingCellCount={fogPendingCellCount || 0}
          fogPendingTriggerCells={fogPendingTriggerCells || []}
          fogEditingGroupId={fogEditingGroupId ?? null}
          selectionCount={selectionCount || 0}
          onFogGroupAdd={onFogGroupAdd}
          onFogGroupDelete={onFogGroupDelete}
          onFogGroupSelect={onFogGroupSelect}
          onFogGroupEdit={onFogGroupEdit}
          onFogConfirmCells={onFogConfirmCells}
          onFogSelectTriggerCells={onFogSelectTriggerCells}
          onFogConfirmTriggerCells={onFogConfirmTriggerCells}
          onFogAddTrigger={onFogAddTrigger}
          onFogRemoveTrigger={onFogRemoveTrigger}
          onFogHighlightTrigger={onFogHighlightTrigger}
          onFogEditTrigger={onFogEditTrigger}
          onFogTriggerMatchModeChange={onFogTriggerMatchModeChange}
          onFogTriggerNegateChange={onFogTriggerNegateChange}
          onFogTriggerGroupModeChange={onFogTriggerGroupModeChange}
          fogPendingTriggerMode={fogPendingTriggerMode}
          onFogFinishGroup={onFogFinishGroup}
          onFogReSelectFogCells={onFogReSelectFogCells}
          onFogCancel={onFogCancel}
        />
      )}

      {isEditor && (
        <div className="tb-section">
          <div className="tb-section-title">Images</div>
          {imageLibrary.length > 0 && (
            <div className="tb-image-grid">
              {imageLibrary.map((img, i) => {
                const isDefault = defaultImages.includes(img)
                return (
                  <div key={i} className="tb-image-thumb-wrap">
                    <button
                      className={`tb-image-thumb ${selectedImageIndex === i ? 'selected' : ''}`}
                      onClick={() => onImageSelect?.(selectedImageIndex === i ? null : i)}
                      title={`Image ${i + 1}`}
                    >
                      <img src={img} alt="" draggable={false} />
                    </button>
                    {onToggleDefaultImage && (
                      <button
                        className={`tb-image-default-star ${isDefault ? 'active' : ''}`}
                        onClick={e => { e.stopPropagation(); onToggleDefaultImage(img) }}
                        title={isDefault
                          ? 'In the shared default images — click to remove for everyone'
                          : 'Add to the shared default images (saves immediately)'}
                      >
                        {isDefault ? '★' : '☆'}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
          <button className="tb-btn" onClick={onImageImport}>Import Image</button>
          {selectedImageIndex !== null && (
            <button className="tb-btn" onClick={onImageApply}>Apply to Cells</button>
          )}
          {onEdgeImageModeToggle && (selectedImageIndex !== null || edgeImageMode) && (
            <button
              className={`tb-btn ${edgeImageMode ? 'selected' : ''}`}
              onClick={onEdgeImageModeToggle}
            >
              {edgeImageMode ? 'Exit Edge Image Mode' : 'Select Edges to Apply'}
            </button>
          )}
          <button className="tb-btn" onClick={onImageRemove}>Remove Image</button>
        </div>
      )}

      {isEditor && onIconAdd && (
        <div className="tb-section">
          <div className="tb-section-title">Icon Library</div>
          <IconBrowser onIconAdd={onIconAdd} />
        </div>
      )}

      <div className="tb-spacer" />
      {onSubmit && (
        <div className="tb-submit">
          <button className="tb-submit-btn" onClick={onSubmit}>Submit</button>
        </div>
      )}
    </div>
  )
}

const CONDITION_OPTIONS: { value: string; label: string }[] = [
  { value: 'value', label: 'Value' },
  { value: 'color:0', label: 'Color: Gray' },
  { value: 'color:1', label: 'Color: Red' },
  { value: 'color:2', label: 'Color: Pink' },
  { value: 'color:3', label: 'Color: Orange' },
  { value: 'color:4', label: 'Color: Yellow' },
  { value: 'color:5', label: 'Color: Green' },
  { value: 'color:6', label: 'Color: Cyan' },
  { value: 'color:7', label: 'Color: Blue' },
  { value: 'color:8', label: 'Color: Purple' },
  { value: 'color:9', label: 'Color: Black' },
  { value: 'mark:circle', label: 'Mark: Circle' },
  { value: 'mark:square', label: 'Mark: Square' },
  { value: 'mark:triangle', label: 'Mark: Triangle' },
  { value: 'mark:diamond', label: 'Mark: Diamond' },
  { value: 'mark:pentagon', label: 'Mark: Pentagon' },
  { value: 'mark:hexagon', label: 'Mark: Hexagon' },
  { value: 'mark:star', label: 'Mark: Star' },
  { value: 'mark:dot', label: 'Mark: Dot' },
  { value: 'mark:bigcircle', label: 'Mark: Big Circle' },
  { value: 'mark:bigcirclefilled', label: 'Mark: Big Circle Filled' },
  { value: 'mark:dashV', label: 'Mark: Dash Vertical' },
  { value: 'mark:dashH', label: 'Mark: Dash Horizontal' },
  { value: 'mark:arrowLeft', label: 'Mark: Arrow Left' },
  { value: 'mark:arrowDown', label: 'Mark: Arrow Down' },
  { value: 'mark:arrowRight', label: 'Mark: Arrow Right' },
  { value: 'mark:arrowUp', label: 'Mark: Arrow Up' },
  { value: 'cross', label: 'Cross' },
]

function FogSection({
  fogGroups, fogEditStep, fogPendingTriggers, fogPendingCellCount, fogPendingTriggerCells, fogEditingGroupId, selectionCount,
  fogPendingTriggerMode,
  onFogGroupAdd, onFogGroupDelete, onFogGroupSelect, onFogGroupEdit, onFogConfirmCells,
  onFogSelectTriggerCells, onFogConfirmTriggerCells,
  onFogAddTrigger, onFogRemoveTrigger, onFogHighlightTrigger, onFogEditTrigger, onFogTriggerMatchModeChange, onFogTriggerNegateChange, onFogTriggerGroupModeChange, onFogFinishGroup, onFogReSelectFogCells, onFogCancel,
}: {
  fogGroups: FogGroup[]
  fogEditStep: 'idle' | 'pickFogCells' | 'pickTriggerCells' | 'pickTrigger'
  fogPendingTriggers: FogTrigger[]
  fogPendingCellCount: number
  fogPendingTriggerCells: CellPosition[]
  fogEditingGroupId: string | null
  selectionCount: number
  fogPendingTriggerMode?: 'all' | 'any'
  onFogGroupAdd?: () => void
  onFogGroupDelete?: (id: string) => void
  onFogGroupSelect?: (id: string) => void
  onFogGroupEdit?: (id: string) => void
  onFogConfirmCells?: () => void
  onFogSelectTriggerCells?: () => void
  onFogConfirmTriggerCells?: () => void
  onFogAddTrigger?: (trigger: FogTrigger) => void
  onFogRemoveTrigger?: (index: number) => void
  onFogHighlightTrigger?: (trigger: FogTrigger) => void
  onFogEditTrigger?: (index: number) => void
  onFogTriggerMatchModeChange?: (index: number, mode: 'all' | 'any') => void
  onFogTriggerNegateChange?: (index: number, negate: boolean) => void
  onFogTriggerGroupModeChange?: (mode: 'all' | 'any') => void
  onFogFinishGroup?: () => void
  onFogReSelectFogCells?: () => void
  onFogCancel?: () => void
}) {
  const [triggerCondition, setTriggerCondition] = useState('value')
  const [triggerValueText, setTriggerValueText] = useState('')

  return (
    <div className="tb-section">
      <div className="tb-section-title">Fog of War</div>

      {fogEditStep === 'idle' && (
        <>
          {fogGroups.map((g, i) => (
            <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, marginBottom: 2 }}>
              <span
                style={{ flex: 1, cursor: 'pointer', textDecoration: 'underline' }}
                onClick={() => onFogGroupSelect?.(g.id)}
                title="Click to highlight cells"
              >
                Group {i + 1}: {g.cells.length} cells, {g.triggers.length} trigger{g.triggers.length !== 1 ? 's' : ''}
              </span>
              <button
                className="tb-btn-sm"
                onClick={() => onFogGroupEdit?.(g.id)}
                title="Edit group"
                style={{ padding: '0 4px', fontSize: 11, lineHeight: 1 }}
              >
                Edit
              </button>
              <button
                className="tb-btn-sm"
                onClick={() => onFogGroupDelete?.(g.id)}
                title="Delete group"
                style={{ padding: '0 4px', fontSize: 14, lineHeight: 1 }}
              >
                &times;
              </button>
            </div>
          ))}
          <button className="tb-btn" onClick={onFogGroupAdd}>Add Fog Group</button>
        </>
      )}

      {fogEditStep === 'pickFogCells' && (
        <>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>
            Select cells to fog, then confirm.
          </div>
          <button
            className="tb-btn"
            onClick={onFogConfirmCells}
            disabled={selectionCount === 0}
          >
            Confirm Cells ({selectionCount} selected)
          </button>
          <button className="tb-btn" onClick={onFogCancel}>Cancel</button>
        </>
      )}

      {fogEditStep === 'pickTriggerCells' && (
        <>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>
            Select trigger cells (any match satisfies the trigger).
          </div>
          <button
            className="tb-btn"
            onClick={onFogConfirmTriggerCells}
            disabled={selectionCount === 0}
          >
            Confirm Trigger Cells ({selectionCount} selected)
          </button>
          <button className="tb-btn" onClick={onFogCancel}>Back</button>
        </>
      )}

      {fogEditStep === 'pickTrigger' && (
        <>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>
            {fogPendingCellCount} fog cells{fogEditingGroupId ? ' (editing)' : ''}. Add trigger conditions.
          </div>

          <button className="tb-btn" onClick={onFogReSelectFogCells} style={{ marginBottom: 4 }}>
            Re-select Fog Cells
          </button>

          <button
            className="tb-btn"
            onClick={onFogSelectTriggerCells}
            style={{ marginBottom: 4 }}
          >
            {fogPendingTriggerCells.length > 0
              ? `Trigger Cells Selected (${fogPendingTriggerCells.length})`
              : 'Select Trigger Cells'}
          </button>

          {fogPendingTriggerCells.length > 0 && (
            <>
              <select
                style={{ width: '100%', fontSize: 12, marginBottom: 4 }}
                value={triggerCondition}
                onChange={e => setTriggerCondition(e.target.value)}
              >
                {CONDITION_OPTIONS.map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>

              {triggerCondition === 'value' && (
                <input
                  type="text"
                  style={{ width: '100%', fontSize: 12, marginBottom: 4, boxSizing: 'border-box' }}
                  value={triggerValueText}
                  onChange={e => setTriggerValueText(e.target.value)}
                  placeholder="Enter value..."
                />
              )}

              <button
                className="tb-btn"
                onClick={() => {
                  if (fogPendingTriggerCells.length === 0) return
                  const condition = triggerCondition === 'value'
                    ? `value:${triggerValueText}`
                    : triggerCondition
                  if (triggerCondition === 'value' && !triggerValueText.trim()) return
                  onFogAddTrigger?.({ cells: [...fogPendingTriggerCells], condition })
                  setTriggerValueText('')
                }}
                disabled={triggerCondition === 'value' && !triggerValueText.trim()}
              >
                Add Trigger
              </button>
            </>
          )}

          {fogPendingTriggers.length > 0 && (
            <div style={{ marginTop: 4 }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', fontStyle: 'italic', display: 'flex', alignItems: 'center', gap: 4 }}>
                Reveal when
                <select
                  style={{ fontSize: 11, padding: '0 2px', border: '1px solid var(--border)', borderRadius: 3, background: 'var(--input-bg)', color: 'var(--text)', cursor: 'pointer' }}
                  value={fogPendingTriggerMode || 'all'}
                  onChange={e => onFogTriggerGroupModeChange?.(e.target.value as 'all' | 'any')}
                  title="Trigger group mode"
                >
                  <option value="all">all of</option>
                  <option value="any">any of</option>
                </select>
                :
              </div>
              {fogPendingTriggers.map((t, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, marginBottom: 1 }}>
                  <select
                    style={{ fontSize: 11, padding: '0 2px', border: '1px solid var(--border)', borderRadius: 3, background: 'var(--input-bg)', color: 'var(--text)', cursor: 'pointer' }}
                    value={`${t.negate ? 'not-' : ''}${t.matchMode || 'any'}`}
                    onChange={e => {
                      const v = e.target.value
                      const neg = v.startsWith('not-')
                      const mode = v.replace('not-', '') as 'all' | 'any'
                      onFogTriggerMatchModeChange?.(i, mode)
                      onFogTriggerNegateChange?.(i, neg)
                    }}
                    title="Match mode"
                  >
                    <option value="all">all of</option>
                    <option value="any">any of</option>
                    <option value="not-all">NOT all of</option>
                    <option value="not-any">NOT any of</option>
                  </select>
                  <span
                    style={{ flex: 1, cursor: 'pointer', textDecoration: 'underline' }}
                    onClick={() => onFogHighlightTrigger?.(t)}
                    title="Click to highlight trigger cells"
                  >
                    {t.cells.length} cell{t.cells.length !== 1 ? 's' : ''} &mdash; {t.condition}
                  </span>
                  <button
                    style={{ padding: '0 3px', fontSize: 11, lineHeight: 1, cursor: 'pointer', background: 'none', border: 'none', color: 'var(--text)' }}
                    onClick={() => onFogEditTrigger?.(i)}
                    title="Edit trigger cells"
                  >
                    Edit
                  </button>
                  <button
                    style={{ padding: '0 3px', fontSize: 12, lineHeight: 1, cursor: 'pointer', background: 'none', border: 'none', color: 'var(--text)' }}
                    onClick={() => onFogRemoveTrigger?.(i)}
                  >
                    &times;
                  </button>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
            <button
              className="tb-btn"
              onClick={onFogFinishGroup}
              style={{ flex: 1 }}
            >
              {fogEditingGroupId ? 'Update Group' : 'Finish Group'}
            </button>
            <button className="tb-btn" onClick={onFogCancel} style={{ flex: 1 }}>Cancel</button>
          </div>
        </>
      )}
    </div>
  )
}
