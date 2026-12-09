import { useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { CircleHelp } from 'lucide-react'

import HelpDrawer from '@/Components/Help/HelpDrawer'
import { resolveHelpTopicKey } from '@/Components/Help/helpTopics'
import useDraggablePosition from '@/Hooks/useDraggablePosition'

// Flush with the window's sides (it is a tab there), 8 px off top and bottom.
const getMargin = () => ({ x: 0, y: 8 })
// Where the old Help tab always sat: on the right edge, centred 160 px down.
const getDefault = ({ vw, w, h }) => ({ left: vw - w, top: 160 - h / 2 })

/**
 * The HELP tab - on the right edge of the window by default, and draggable
 * anywhere (useDraggablePosition, saved as "helpButton").
 *
 * A click opens the Help drawer with the help of the screen that is open:
 * the topic comes from the URL (helpTopics.resolveHelpTopicKey), so it
 * follows the route on its own. On the dashboard that is the general help,
 * whose module list can open any module's help in place (browseKey) - reset
 * to the screen's own topic on every open.
 *
 * Parked on a side of the window it is drawn as a tab, square on that side;
 * anywhere else it is a rounded pill. Report an Issue, where this tab used
 * to go, is now in the drawer's footer (and still in the page footer).
 */
export default function HelpTab() {
  const { pathname } = useLocation()
  const routeKey = resolveHelpTopicKey(pathname)

  const [open, setOpen] = useState(false)
  const [browseKey, setBrowseKey] = useState(null)
  // Focus comes back here when the drawer closes.
  const buttonRef = useRef(null)
  const { ref: placeRef, style, handlers, dragging, docked } = useDraggablePosition({
    id: 'helpButton',
    getMargin,
    getDefault,
  })

  const openHelp = () => {
    setBrowseKey(null)
    setOpen(true)
  }

  const shape = docked === 'right' ? 'rounded-l-lg' : docked === 'left' ? 'rounded-r-lg' : 'rounded-lg'

  return (
    <>
      <div
        ref={placeRef}
        style={style}
        {...handlers}
        className={`fixed z-40 touch-none select-none ${dragging ? 'cursor-grabbing' : ''}`}
      >
        <button
          ref={buttonRef}
          type="button"
          onClick={openHelp}
          title="Help - drag to move"
          aria-label="Help"
          aria-haspopup="dialog"
          aria-expanded={open}
          className={[
            'flex flex-col items-center gap-1.5 bg-brand px-1.5 py-2.5 text-brand-foreground shadow-md',
            'transition-[background-color,box-shadow,transform] duration-200 ease-out',
            'hover:bg-brand-dark hover:shadow-lg active:scale-95 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none',
            dragging ? 'scale-105 cursor-grabbing shadow-xl' : 'cursor-pointer',
            shape,
          ].join(' ')}
        >
          <CircleHelp className="size-4" aria-hidden />
          {/* `vertical-rl` + `upright`: the letters stay upright and read top to bottom. */}
          <span className="text-[11px] leading-none font-semibold tracking-[0.3em] [text-orientation:upright] [writing-mode:vertical-rl]">
            HELP
          </span>
        </button>
      </div>

      <HelpDrawer
        open={open}
        onOpenChange={setOpen}
        topicKey={browseKey ?? routeKey}
        onSelectTopic={setBrowseKey}
        onBack={browseKey ? () => setBrowseKey(null) : undefined}
        onCloseAutoFocus={() => buttonRef.current?.focus()}
      />
    </>
  )
}
