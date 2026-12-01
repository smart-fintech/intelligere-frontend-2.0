import { useEffect, useRef, useState } from 'react'
import { CircleCheck, CloudUpload, FileCheck, Plus, Replace, Trash2 } from 'lucide-react'

import { formatBytes } from '@/Components/Common/Loader/helpers'
import Spinner from '@/Components/Common/Loader/Spinner'
import { Button } from '@/Components/ui/button'
import { cn } from '@/Library/utils'

/**
 * The upload form's file box. `files` belongs to the form.
 *
 *   empty    one large area, to click or drop on
 *   filled   a row per file - its name and size, Change and Remove - and a
 *            smaller area under them to add more
 *
 * A file picked with Change, or dropped on a row, takes that row's place.
 *
 *   onChange    called with the new list of files
 *   uploading   the file going up now, counted from 1; 0 when idle. Nothing can
 *               be changed while a file is going up.
 */

const AREA_CLASS =
  'flex w-full cursor-pointer items-center justify-center rounded-md border border-dashed px-4 text-sm font-medium text-brand outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-60'
const IDLE_CLASS = 'border-input hover:border-brand/50'
const DRAGGED_OVER_CLASS = 'border-brand bg-brand-soft'

export default function DocumentFilesField({ files, onChange, uploading }) {
  const inputRef = useRef(null)
  const placeRef = useRef(0) // where the files being picked go: a row's place, or the end
  const [draggedOver, setDraggedOver] = useState(null) // the place a drag is over
  const busy = uploading > 0

  /** A drop that misses would have the browser open the file in place of the app. */
  useEffect(() => {
    const refuse = (event) => {
      if (event.defaultPrevented) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'none'
    }
    window.addEventListener('dragover', refuse)
    window.addEventListener('drop', refuse)
    return () => {
      window.removeEventListener('dragover', refuse)
      window.removeEventListener('drop', refuse)
    }
  }, [])

  const put = (place, picked) => {
    if (!busy && picked.length > 0) onChange(files.toSpliced(place, 1, ...picked))
  }

  const pick = (place) => {
    placeRef.current = place
    inputRef.current.click()
  }

  const handlePicked = (event) => {
    /**
     * Copied out before the box is cleared: `files` is the box's own live list,
     * and clearing the box empties it. Never hand it on to be read later - a
     * state updater, say, may only run once it is already empty.
     */
    const picked = Array.from(event.target.files)
    // Cleared, so choosing the same file again still fires `change`.
    event.target.value = ''
    put(placeRef.current, picked)
  }

  const dropOn = (place) => ({
    onDragOver: (event) => {
      if (busy) return
      event.preventDefault()
      setDraggedOver(place)
    },
    onDragLeave: (event) => {
      // Moving onto something inside the area is not leaving it.
      if (!event.currentTarget.contains(event.relatedTarget)) setDraggedOver(null)
    },
    onDrop: (event) => {
      if (busy) return
      event.preventDefault()
      setDraggedOver(null)
      put(place, Array.from(event.dataTransfer.files))
    },
  })

  const renderStatus = (index) => {
    if (draggedOver === index) return 'Drop to replace this file'
    if (busy && index === uploading - 1) return 'Uploading...'
    if (busy && index < uploading - 1) return 'Uploaded'
    return 'Selected'
  }

  const renderIcon = (index) => {
    if (busy && index === uploading - 1) return <Spinner size="sm" className="text-brand" />
    if (busy && index < uploading - 1) return <CircleCheck className="size-5 shrink-0 text-emerald-600" />
    return <FileCheck className="size-5 shrink-0 text-emerald-600" />
  }

  const end = files.length

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={handlePicked}
      />

      {files.length > 0 ? (
        <ul className="space-y-2">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${index}`}
              {...dropOn(index)}
              className={cn(
                'flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-sm',
                draggedOver === index ? cn('border-dashed', DRAGGED_OVER_CLASS) : 'border-brand/40 bg-brand-soft/40',
              )}
            >
              {renderIcon(index)}
              <div className="min-w-0 flex-1 basis-40">
                <p className="truncate font-medium" title={file.name}>
                  {file.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatBytes(file.size) || '0 B'} - {renderStatus(index)}
                </p>
              </div>
              <div className="ml-auto flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  icon={Replace}
                  aria-label={`Change ${file.name}`}
                  disabled={busy}
                  onClick={() => pick(index)}
                >
                  Change
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  icon={Trash2}
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  aria-label={`Remove ${file.name}`}
                  disabled={busy}
                  onClick={() => onChange(files.toSpliced(index, 1))}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <button
        type="button"
        disabled={busy}
        onClick={() => pick(end)}
        {...dropOn(end)}
        className={cn(
          AREA_CLASS,
          end === 0 ? 'flex-col gap-1 py-6' : 'gap-2 py-2',
          draggedOver === end ? DRAGGED_OVER_CLASS : IDLE_CLASS,
        )}
      >
        {end === 0 ? (
          <>
            <CloudUpload className="size-7" />
            <span>{draggedOver === end ? 'Drop to select' : 'Select or Drop Document'}</span>
            <span className="text-xs font-normal text-muted-foreground">Click to browse, or drag a file here</span>
          </>
        ) : (
          <>
            <Plus className="size-4" />
            <span>{draggedOver === end ? 'Drop to add' : 'Add another document'}</span>
          </>
        )}
      </button>
    </div>
  )
}
