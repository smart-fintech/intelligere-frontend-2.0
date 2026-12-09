import { Accordion, Dialog as DialogPrimitive } from 'radix-ui'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  BookOpenText,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  CirclePlay,
  LifeBuoy,
  Move,
  Play,
  X,
} from 'lucide-react'

import { Button } from '@/Components/ui/button'
import { PRODUCT_MODULES } from '@/Constants/dashboardModules'
import { ROUTES } from '@/Constants/routes'
import useModuleVisibility from '@/Hooks/useModuleVisibility'
import { resetFloatingPositions } from '@/Hooks/useDraggablePosition'
import { toast } from '@/Library/toast'

import { getHelpTopic, hasHelpTopic, readYoutubeLink } from './helpTopics'

/**
 * The Help drawer: slides in from the right with the help of one screen.
 *
 *   <HelpDrawer open={open} onOpenChange={setOpen} topicKey="Bank Statement"
 *               onSelectTopic={setKey} onBack={...} />
 *
 *   topicKey       which help to show (helpTopics.resolveHelpTopicKey); null
 *                  or a key with no content shows the empty state
 *   onSelectTopic  (key) => void - the dashboard's module list and the empty
 *                  state's "general help" open another topic in place
 *   onBack         optional; shows a back arrow (used after onSelectTopic)
 *   onCloseAutoFocus  optional; called on close to put the focus back on
 *                  what opened it (Radix only does that for its own Trigger)
 *
 * It only TELLS - nothing in it runs a module's action. Content lives in
 * helpContent.js.
 *
 * A Radix dialog, like every modal in the app: focus moves into it (and back
 * through onCloseAutoFocus on close), Escape and a click on the dimmed page close
 * it. z-50 = the app's dialogs; the Copilot window (z-60) still goes above.
 */
export default function HelpDrawer({ open, onOpenChange, topicKey, onSelectTopic, onBack, onCloseAutoFocus }) {
  const topic = getHelpTopic(topicKey)
  const Icon = topic?.icon ?? CircleHelp

  const resetPositions = () => {
    resetFloatingPositions()
    toast.success('HELP and ASK are back in their places')
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/30 duration-300 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 dark:bg-black/50" />

        <DialogPrimitive.Content
          onCloseAutoFocus={(event) => {
            if (!onCloseAutoFocus) return
            event.preventDefault()
            onCloseAutoFocus()
          }}
          className={[
            'fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-border bg-card text-card-foreground shadow-2xl outline-none sm:max-w-md',
            'ease-out data-[state=open]:animate-in data-[state=open]:duration-300 data-[state=open]:slide-in-from-right',
            'data-[state=closed]:animate-out data-[state=closed]:duration-200 data-[state=closed]:slide-out-to-right',
          ].join(' ')}
        >
          {/* ---- Header: module name, help icon, close ---- */}
          <header className="flex shrink-0 items-center gap-3 bg-linear-to-r from-brand to-brand-dark px-4 py-4 text-brand-foreground sm:px-5">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back"
                title="Back"
                className="-ml-1 rounded-md p-1.5 transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none"
              >
                <ArrowLeft className="size-4" />
              </button>
            )}
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/20">
              <Icon className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1 text-[11px] font-medium tracking-wider uppercase opacity-80">
                <CircleHelp className="size-3" />
                Help
              </p>
              <DialogPrimitive.Title className="truncate text-base leading-tight font-semibold">
                {topic?.title ?? 'Help'}
              </DialogPrimitive.Title>
            </div>
            <DialogPrimitive.Close
              aria-label="Close help"
              title="Close"
              className="rounded-md p-1.5 transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none"
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          </header>

          {/* ---- Body: the only part that scrolls ---- */}
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-4 py-5 sm:px-5">
            {topic ? (
              <TopicBody topic={topic} onSelectTopic={onSelectTopic} />
            ) : (
              <EmptyState onSelectTopic={onSelectTopic} />
            )}
          </div>

          {/* ---- Footer: the old Help tab's destination, and the reset ---- */}
          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border px-4 py-3 sm:px-5">
            <Link
              to={ROUTES.ISSUE}
              onClick={() => onOpenChange(false)}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline focus-visible:underline focus-visible:outline-none"
            >
              <LifeBuoy className="size-4" />
              Still stuck? Report an Issue
            </Link>
            <button
              type="button"
              onClick={resetPositions}
              title="Put the HELP and ASK buttons back where they started"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none"
            >
              <Move className="size-3.5" />
              Reset button positions
            </button>
          </footer>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

/* ------------------------------------------------------------------ */
/* The sections                                                        */
/* ------------------------------------------------------------------ */

function TopicBody({ topic, onSelectTopic }) {
  return (
    <>
      <section className="rounded-lg border border-brand/15 bg-brand-soft p-4 dark:border-brand/30 dark:bg-brand/10">
        <DialogPrimitive.Description className="text-sm leading-relaxed text-foreground/80">
          {topic.description}
        </DialogPrimitive.Description>
      </section>

      {topic.highlights?.length > 0 && <Highlights items={topic.highlights} />}

      {topic.steps.length > 0 && <Steps key={topic.key} steps={topic.steps} />}

      {topic.showModules && <ModuleGuides onSelectTopic={onSelectTopic} />}

      <DemoVideo title={topic.title} youtubeUrl={topic.youtubeUrl} />
    </>
  )
}

function SectionHeading({ children, aside }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-2">
      <h3 className="text-sm font-semibold text-foreground">{children}</h3>
      {aside && <span className="text-xs text-muted-foreground">{aside}</span>}
    </div>
  )
}

function Highlights({ items }) {
  return (
    <section>
      <SectionHeading>What Intelligere does</SectionHeading>
      <ul className="grid gap-2 sm:grid-cols-2">
        {items.map(({ title, text, icon: ItemIcon = Check }) => (
          <li key={title} className="flex gap-2.5 rounded-lg border border-border p-3">
            <ItemIcon className="mt-0.5 size-4 shrink-0 text-brand" />
            <div className="min-w-0">
              <p className="text-sm font-medium">{title}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The step-by-step guide: one accordion row per step, the first one open. */
function Steps({ steps }) {
  return (
    <section>
      <SectionHeading aside={`${steps.length} ${steps.length === 1 ? 'step' : 'steps'}`}>Step-by-step guide</SectionHeading>
      <Accordion.Root type="multiple" defaultValue={['step-0']} className="space-y-2">
        {steps.map((step, index) => {
          const StepIcon = step.icon ?? BookOpenText
          return (
            <Accordion.Item
              key={step.title}
              value={`step-${index}`}
              className="overflow-hidden rounded-lg border border-border bg-card transition-[border-color,box-shadow] data-[state=open]:border-brand/40 data-[state=open]:shadow-sm"
            >
              <Accordion.Header>
                <Accordion.Trigger className="group flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-semibold text-brand-foreground">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                      Step {index + 1}
                    </span>
                    <span className="block text-sm leading-snug font-medium">{step.title}</span>
                  </span>
                  <StepIcon className="size-4 shrink-0 text-brand/80" aria-hidden />
                  <ChevronDown
                    className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180"
                    aria-hidden
                  />
                </Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Content className="overflow-hidden data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
                <div className="space-y-2 border-t border-border/70 px-3 py-3 pl-13 text-sm text-muted-foreground">
                  {step.summary && <p className="leading-relaxed">{step.summary}</p>}
                  {step.points?.length > 0 && (
                    <ul className="space-y-1.5">
                      {step.points.map((point) => (
                        <li key={point} className="flex gap-2 leading-relaxed">
                          <Check className="mt-0.5 size-3.5 shrink-0 text-brand" aria-hidden />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Accordion.Content>
            </Accordion.Item>
          )
        })}
      </Accordion.Root>
    </section>
  )
}

/** The dashboard's list of the user's modules, each opening its own help. */
function ModuleGuides({ onSelectTopic }) {
  // The same modules as the dashboard grid and the sidebar.
  const { isHidden } = useModuleVisibility()
  const modules = PRODUCT_MODULES.filter((module) => !isHidden(module.key) && hasHelpTopic(module.key))
  if (modules.length === 0) return null

  return (
    <section>
      <SectionHeading aside={`${modules.length} modules`}>Module guides</SectionHeading>
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {modules.map(({ key, name, icon: ModuleIcon, description }) => (
          <li key={key}>
            <button
              type="button"
              onClick={() => onSelectTopic(key)}
              className="group flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand dark:bg-brand/15">
                <ModuleIcon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{name}</span>
                {description && <span className="block truncate text-xs text-muted-foreground">{description}</span>}
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** "Watch Module Demo": the video's thumbnail and a button that opens it on YouTube. */
function DemoVideo({ title, youtubeUrl }) {
  const video = readYoutubeLink(youtubeUrl)

  const watch = () => {
    if (video) window.open(video.url, '_blank', 'noopener,noreferrer')
  }

  return (
    <section>
      <SectionHeading>Watch Module Demo</SectionHeading>
      <div className="overflow-hidden rounded-xl border border-border">
        <button
          type="button"
          onClick={watch}
          disabled={!video}
          tabIndex={-1}
          aria-hidden
          className="relative block aspect-video w-full cursor-pointer overflow-hidden bg-linear-to-br from-slate-800 via-slate-700 to-brand-dark disabled:cursor-default"
        >
          {video?.thumbnail && (
            <img
              src={video.thumbnail}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={(event) => {
                event.currentTarget.hidden = true
              }}
              className="absolute inset-0 size-full object-cover"
            />
          )}
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-2">
            <span className="flex size-12 items-center justify-center rounded-full bg-white/90 text-red-600 shadow-lg">
              <Play className="ml-0.5 size-5 fill-current" />
            </span>
            {!video && <span className="text-xs font-medium text-white/80">Demo video coming soon</span>}
          </span>
        </button>
        <div className="flex items-center justify-between gap-3 p-3">
          <p className="min-w-0 text-xs text-muted-foreground">
            {video ? `See ${title} in action on YouTube.` : `The ${title} demo will be added here.`}
          </p>
          <Button size="sm" onClick={watch} disabled={!video} aria-label={`Watch the ${title} demo on YouTube`}>
            <CirclePlay />
            Watch Demo
          </Button>
        </div>
      </div>
    </section>
  )
}

function EmptyState({ onSelectTopic }) {
  return (
    <div className="flex flex-col items-center px-4 py-12 text-center">
      <span className="mb-4 flex size-14 items-center justify-center rounded-full bg-brand-soft text-brand dark:bg-brand/15">
        <CircleHelp className="size-7" />
      </span>
      <p className="text-base font-semibold">Help for this screen is coming soon</p>
      <DialogPrimitive.Description className="mt-1.5 max-w-xs text-sm text-muted-foreground">
        There is no guide for this page yet. The general help covers the basics of Intelligere.
      </DialogPrimitive.Description>
      <Button size="sm" className="mt-5" onClick={() => onSelectTopic('dashboard')}>
        <BookOpenText />
        Open general help
      </Button>
    </div>
  )
}
