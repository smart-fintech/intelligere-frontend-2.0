/**
 * Details - one vendor of the Vendor tab, read only, the whole record the
 * list sent (POST inventory/vendor_create/ { company_id }). The list already
 * carries every profile field, so opening this costs no request.
 *
 *   header     who it is, its contacts and whether THIS company has verified it
 *   tabs       General Information       overview, company details, ratings
 *              Manufacturing & Quality   capability, machinery, quality control + equipment
 *              Certifications & Documents
 *
 * The profile parts are drawn with the Procurement vendor profile's pieces
 * (Procurement/Components/VendorProfileModal, Procurement/vendorProfile), so
 * a field reads the same in both places. Values are shown by their shape, as
 * they arrived - nothing is reshaped first, so a value in an older shape (a
 * text where a list is expected, say) is still shown, never dropped. Keys the
 * reply carries that are not described here are listed under their own names.
 *
 * `company_details` and `rating` are filed by company id; only the active
 * company's entry is read (the list holds only that one anyway).
 *
 * Props:
 *   vendor     the vendor exactly as the list sent it
 *   companyId  the active company
 *   onClose()  X / Escape / Close
 */

import { useState } from 'react'
import {
  Award,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Factory,
  FileText,
  Hash,
  ImageOff,
  Landmark,
  Layers,
  Mail,
  MapPin,
  MessageCircle,
  Microscope,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Star,
  Wrench,
} from 'lucide-react'

import { Modal } from '@/Components/Common/Modal'
import { StarRating } from '@/Components/Common/StarRating'
import { Button } from '@/Components/ui/button'
import { VENDOR_OVERALL_RATING, VENDOR_RATING_CRITERIA, VENDOR_RATING_MAX } from '@/Constants/inventory'
import { showTime12 } from '@/Library/timeOfDay'
import { cn } from '@/Library/utils'
import { DocumentButton } from '@/Modules/Procurement/Components/DocumentPreview'
import {
  AnyValue,
  Chips,
  Item,
  NotProvided,
  RecordCell,
  RecordTable,
  SectionCard,
} from '@/Modules/Procurement/Components/VendorProfileModal'
import { fileName } from '@/Modules/Procurement/procurement'
import {
  VENDOR_PROFILE_SECTIONS,
  isBlank,
  isInputDate,
  olderBusinessStart,
  sectionField,
  titleOf,
} from '@/Modules/Procurement/vendorProfile'
import { getVendorId, vendorCompanyDetails, vendorRating } from '@/Services/Inventory/vendorService'
import { formatDate } from '@/Utils/date'

/* ------------------------------------------------------------------ */
/* What is shown where                                                */
/* ------------------------------------------------------------------ */

const PROFILE = Object.fromEntries(VENDOR_PROFILE_SECTIONS.map((section) => [section.key, section]))

/** The vendor's own fields. Business Start From is kept in `years_in_business` (see olderBusinessStart). */
const BASIC_FIELDS = [
  { key: 'vendor_company_name', label: 'Vendor Company Name' },
  { key: 'vendor_id', label: 'Vendor ID' },
  { key: 'contact', label: 'Contact Number' },
  { key: 'email', label: 'Email' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'gst_no', label: 'GST Number' },
  { key: 'pan_no', label: 'PAN Number' },
  { key: 'constitution', label: 'Constitution' },
  { key: 'years_in_business', label: 'Business Start From' },
  { key: 'manufacturing_location', label: 'Manufacturing Location' },
  { key: 'country', label: 'Country' },
  { key: 'state', label: 'State' },
  { key: 'city', label: 'City' },
  { key: 'address', label: 'Address', wide: true },
]

const RECORD_FIELDS = [
  { key: 'created_at', label: 'Created At' },
  { key: 'updated_at', label: 'Updated At' },
]

/** The active company's entry of `company_details`. */
const COMPANY_FIELDS = [
  { key: 'ledger_name', label: 'Ledger Name' },
  { key: 'company_name', label: 'Company Name' },
  { key: 'company_email', label: 'Company Email' },
  { key: 'company_phone', label: 'Company Phone' },
  { key: 'company_gst_no', label: 'Company GST Number' },
  { key: 'is_verified', label: 'Verification Status' },
  { key: 'is_deleted', label: 'Deletion Status' },
]

/** Root keys with a place of their own - anything else the reply carries goes under Other Details. */
const PLACED_KEYS = new Set([
  ...BASIC_FIELDS.map((field) => field.key),
  ...RECORD_FIELDS.map((field) => field.key),
  'id',
  'company_details',
  'rating',
  ...VENDOR_PROFILE_SECTIONS.map((section) => section.key),
])

/** The number printed on a document's card, read from the vendor (then the documents object). */
const DOCUMENT_NUMBER_KEYS = { gst_certificate: 'gst_no', pan_card: 'pan_no', msme_certificate: 'msme_no' }

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

/** A stored document address that can be opened - anything else is not offered as a link. */
const linkOf = (value) => (typeof value === 'string' && /^https?:\/\/\S+$/i.test(value.trim()) ? value.trim() : null)

const isImage = (url) => /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(fileName(url))

/** Whether a score is there to show - 0 is a score, null and '' are not. */
const hasScore = (value) => value !== null && value !== undefined && value !== '' && typeof value !== 'boolean'

const recordsOf = (value) => (Array.isArray(value) ? value.filter((record) => !isBlank(record)) : [])


const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const two = (value) => String(value).padStart(2, '0')

/**
 * A stored time in the app's date format plus a 12-hour time. The list sends
 * "23-Dec-26 10:30 AM" (DISPLAY_DATETIME_FORMAT); a full timestamp is read
 * too. Anything else is shown as it came rather than guessed at.
 */
const formatDateTime = (value) => {
  const text = String(value).trim()
  const named = /^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})\s+(\d{1,2}):(\d{2})\s*([AP]M)$/i.exec(text)
  if (named) {
    const month = MONTHS.indexOf(named[2].toLowerCase()) + 1
    if (month > 0) {
      const year = named[3].length === 2 ? `20${named[3]}` : named[3]
      return `${two(named[1])}-${two(month)}-${year} ${two(named[4])}:${named[5]} ${named[6].toUpperCase()}`
    }
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) {
    const date = new Date(text)
    if (!Number.isNaN(date.getTime())) {
      return `${formatDate(date)} ${showTime12(`${two(date.getHours())}:${two(date.getMinutes())}`)}`
    }
  }
  return text
}

/* ------------------------------------------------------------------ */
/* Small pieces                                                       */
/* ------------------------------------------------------------------ */

const PILL_TONES = {
  good: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
  warn: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
  bad: 'bg-destructive/10 text-destructive',
}

function Pill({ tone, icon: Icon, children }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium', PILL_TONES[tone])}>
      {Icon ? <Icon className="size-3.5" /> : null}
      {children}
    </span>
  )
}

/** Verified only on exactly `true` - the same rule as the rest of the Vendor tab. */
function VerifiedPill({ details }) {
  if (!details) return <NotProvided />
  return details.is_verified === true ? (
    <Pill tone="good" icon={ShieldCheck}>
      Verified
    </Pill>
  ) : (
    <Pill tone="warn" icon={ShieldAlert}>
      Not Verified
    </Pill>
  )
}

function DeletedPill({ details }) {
  if (!details || details.is_deleted === null || details.is_deleted === undefined) return <NotProvided />
  return details.is_deleted === true ? <Pill tone="bad">Deleted</Pill> : <Pill tone="good">Active</Pill>
}

/**
 * A labelled grid of values: `fields` first, then any `extras` as [key, value].
 * Three columns across a full-width card; `columns={2}` in a half-width one
 * (its fields must not be `wide`, which spans three).
 */
function FieldGrid({ fields, values, render, extras = [], columns = 3 }) {
  return (
    <dl
      className={cn(
        'grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2',
        columns === 3 && 'lg:grid-cols-3',
      )}
    >
      {fields.map((field) => (
        <Item key={field.key} label={field.label} wide={field.wide}>
          {render ? render(field, values?.[field.key]) : <AnyValue value={values?.[field.key]} />}
        </Item>
      ))}
      {extras.map(([key, value]) => (
        <Item key={key} label={titleOf(key)}>
          <AnyValue value={value} />
        </Item>
      ))}
    </dl>
  )
}

/** The keys of `values` that `fields` do not list and that hold something. */
const extrasOf = (values, fields, skip = []) => {
  if (!isPlainObject(values)) return []
  const known = new Set([...fields.map((field) => field.key), ...skip])
  return Object.entries(values).filter(([key, value]) => !known.has(key) && !isBlank(value))
}

/**
 * A small look at a document: the image itself, or a file icon for a PDF or
 * an image that would not load - never a broken picture.
 */
function DocumentThumb({ url, title, className }) {
  const [failed, setFailed] = useState(null)
  const image = isImage(url) && failed !== url
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted/40',
        className,
      )}
    >
      {image ? (
        <img
          src={url}
          alt={`${title} preview`}
          loading="lazy"
          className="size-full object-cover object-top"
          onError={() => setFailed(url)}
        />
      ) : failed === url ? (
        <ImageOff className="size-5 text-muted-foreground" aria-label="Preview not available" />
      ) : (
        <FileText className="size-5 text-brand" aria-hidden="true" />
      )}
    </span>
  )
}

/** A document in a table cell: a small preview and View. */
function DocumentCell({ value, title }) {
  if (isBlank(value)) return <span className="text-muted-foreground">--</span>
  const url = linkOf(value)
  if (!url) {
    return (
      <span className="text-xs text-muted-foreground italic" title={String(value)}>
        Invalid link
      </span>
    )
  }
  return (
    <span className="flex items-center gap-2">
      <DocumentThumb url={url} title={title} className="size-10" />
      <DocumentButton url={url} title={title} />
    </span>
  )
}

/* ------------------------------------------------------------------ */
/* The tabs                                                           */
/* ------------------------------------------------------------------ */

function BusinessStart({ value }) {
  if (isBlank(value)) return <NotProvided />
  if (isInputDate(value)) return formatDate(value)
  return olderBusinessStart(value)
}

function RatingPanel({ rating }) {
  if (isBlank(rating)) return <NotProvided>This company has not rated this vendor yet.</NotProvided>
  if (!isPlainObject(rating)) return <AnyValue value={rating} />

  const overall = rating[VENDOR_OVERALL_RATING]
  // The nine in the app's order, then any other score the reply carries.
  const names = [
    ...VENDOR_RATING_CRITERIA,
    ...Object.keys(rating).filter((name) => name !== VENDOR_OVERALL_RATING && !VENDOR_RATING_CRITERIA.includes(name)),
  ]

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[200px_minmax(0,1fr)]">
      <div className="flex flex-col items-center justify-center gap-1.5 rounded-md border border-border bg-brand-soft/40 p-4 text-center">
        <p className="text-xs font-medium text-brand-muted">{VENDOR_OVERALL_RATING}</p>
        <p className="text-3xl font-semibold text-brand tabular-nums">{hasScore(overall) ? String(overall) : '--'}</p>
        {hasScore(overall) ? (
          <StarRating label={VENDOR_OVERALL_RATING} value={overall} max={VENDOR_RATING_MAX} readOnly />
        ) : null}
      </div>

      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {names.map((name) => {
          const value = rating[name]
          const numeric = hasScore(value) && Number.isFinite(Number(value))
          return (
            <li
              key={name}
              className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2"
            >
              <span className="min-w-0 text-sm text-foreground">{name}</span>
              <span className="flex shrink-0 items-center gap-2 text-sm font-medium">
                {numeric ? (
                  <>
                    <StarRating label={name} value={value} max={VENDOR_RATING_MAX} readOnly size="sm" />
                    <span className="w-7 text-right tabular-nums">{String(value)}</span>
                  </>
                ) : hasScore(value) ? (
                  <AnyValue value={value} />
                ) : (
                  <span className="text-muted-foreground">--</span>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Tab 1: who the vendor is, what this company holds on it, and how it rates it. */
function GeneralTab({ vendor, details, rating }) {
  const values = { ...vendor, vendor_id: getVendorId(vendor) }
  const others = extrasOf(vendor, [], [...PLACED_KEYS])
  return (
    <div className="space-y-4">
      <SectionCard icon={Building2} title="Vendor Overview">
        <FieldGrid
          fields={BASIC_FIELDS}
          values={values}
          render={(field, value) =>
            field.key === 'years_in_business' ? <BusinessStart value={value} /> : <AnyValue value={value} />
          }
        />
      </SectionCard>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        <SectionCard icon={Landmark} title="Company Details" meta="For the selected company">
          {details ? (
            <FieldGrid
              columns={2}
              fields={COMPANY_FIELDS}
              values={details}
              extras={extrasOf(details, COMPANY_FIELDS)}
              render={(field, value) => {
                if (field.key === 'is_verified') return <VerifiedPill details={details} />
                if (field.key === 'is_deleted') return <DeletedPill details={details} />
                return <AnyValue value={value} />
              }}
            />
          ) : (
            <NotProvided>This vendor has no details for the selected company.</NotProvided>
          )}
        </SectionCard>

        <div className="space-y-4">
          <SectionCard icon={CalendarClock} title="Record Information">
            <FieldGrid
              columns={2}
              fields={RECORD_FIELDS}
              values={vendor}
              render={(field, value) => (isBlank(value) ? <NotProvided /> : formatDateTime(value))}
            />
          </SectionCard>

          {/* Root keys the reply carries that have no place above. */}
          {others.length ? (
            <SectionCard icon={Layers} title="Other Details">
              <FieldGrid columns={2} fields={[]} extras={others} />
            </SectionCard>
          ) : null}
        </div>
      </div>

      <SectionCard icon={Star} title="Vendor Ratings" meta="Given by the selected company">
        <RatingPanel rating={rating} />
      </SectionCard>
    </div>
  )
}

function ManufacturingTab({ value }) {
  const section = PROFILE.manufacturing_capability
  return (
    <SectionCard icon={Factory} title={section.title}>
      {isBlank(value) || isPlainObject(value) ? (
        <FieldGrid fields={section.fields} values={value} extras={extrasOf(value, section.fields)} />
      ) : (
        // Not an object (an older shape): shown as it is.
        <AnyValue value={value} />
      )}
    </SectionCard>
  )
}

/**
 * The records of a list section as a table - every record, the described
 * columns first and any other key a record carries after them.
 */
function Records({ section, value, empty }) {
  const records = recordsOf(value)
  if (!Array.isArray(value) && !isBlank(value)) return <AnyValue value={value} />
  if (records.length === 0) return <NotProvided>{empty}</NotProvided>
  if (records.some((record) => !isPlainObject(record))) return <AnyValue value={records} />

  const field = sectionField(section)
  const known = new Set(field.fields.map((subField) => subField.key))
  const extraColumns = [...new Set(records.flatMap((record) => Object.keys(record)))]
    .filter((key) => !known.has(key))
    .map((key) => ({ key, label: titleOf(key) }))

  return (
    <RecordTable
      columns={[...field.fields, ...extraColumns]}
      records={records}
      cell={(record, column) => {
        const cell = record[column.key]
        if (!known.has(column.key))
          return isBlank(cell) ? <span className="text-muted-foreground">--</span> : <AnyValue value={cell} />
        if (column.type === 'file') return <DocumentCell value={cell} title={record.certificate_name || column.label} />
        if (typeof cell === 'boolean') return cell ? 'Yes' : 'No'
        return <RecordCell field={column} value={cell} />
      }}
    />
  )
}

const entriesMeta = (value) => {
  const count = recordsOf(value).length
  return count ? `${count} ${count === 1 ? 'entry' : 'entries'}` : null
}

function ListSectionTab({ sectionKey, icon, value, empty }) {
  const section = PROFILE[sectionKey]
  return (
    <SectionCard icon={icon} title={section.title} meta={entriesMeta(value)}>
      <Records section={section} value={value} empty={empty} />
    </SectionCard>
  )
}

/** Quality Control beside Quality Equipment - both short, so one row between them. */
function QualitySections({ vendor }) {
  const control = vendor.quality_control
  const items = recordsOf(control)
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
      <SectionCard icon={ClipboardCheck} title={PROFILE.quality_control.title} meta={entriesMeta(control)}>
        {!Array.isArray(control) && !isBlank(control) ? (
          <AnyValue value={control} />
        ) : items.length === 0 ? (
          <NotProvided>Nothing added yet.</NotProvided>
        ) : items.every((item) => typeof item !== 'object') ? (
          <Chips items={items} icon={CheckCircle2} />
        ) : (
          <AnyValue value={items} />
        )}
      </SectionCard>
      <ListSectionTab
        sectionKey="quality_equipment"
        icon={Microscope}
        value={vendor.quality_equipment}
        empty="No quality equipment added."
      />
    </div>
  )
}

/** One document as a card: its name and number, a preview, and View. */
function DocumentCard({ label, number, value }) {
  const url = linkOf(value)
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/20 p-3">
      <div className="flex items-start gap-2">
        <FileText className="mt-0.5 size-4 shrink-0 text-brand" />
        <div className="min-w-0">
          <p className="text-sm font-medium">{label}</p>
          {isBlank(number) ? null : <p className="text-xs break-all text-muted-foreground">{String(number)}</p>}
        </div>
      </div>
      {url ? (
        <DocumentThumb url={url} title={label} className="h-32 w-full" />
      ) : (
        <span className="flex h-32 w-full items-center justify-center rounded-md border border-dashed border-border text-xs text-muted-foreground italic">
          {isBlank(value) ? 'Not uploaded' : 'Invalid link'}
        </span>
      )}
      {url ? (
        <div className="mt-auto">
          <DocumentButton url={url} title={label} />
        </div>
      ) : null}
    </div>
  )
}

function DocumentsTab({ vendor }) {
  const section = PROFILE.company_documents
  const documents = vendor.company_documents
  if (!isBlank(documents) && !isPlainObject(documents)) {
    return (
      <SectionCard icon={FileText} title={section.title}>
        <AnyValue value={documents} />
      </SectionCard>
    )
  }
  const values = isPlainObject(documents) ? documents : {}
  const numberOf = (key) => {
    const numberKey = DOCUMENT_NUMBER_KEYS[key]
    return numberKey ? (isBlank(vendor[numberKey]) ? values[numberKey] : vendor[numberKey]) : null
  }
  // Keys the config does not list: a link is one more document, anything else a value.
  const extras = extrasOf(values, section.fields, Object.values(DOCUMENT_NUMBER_KEYS))
  const extraDocuments = extras.filter(([, value]) => linkOf(value))
  const extraValues = extras.filter(([, value]) => !linkOf(value))

  return (
    <SectionCard icon={FileText} title={section.title}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {section.fields.map((field) => (
          <DocumentCard key={field.key} label={field.label} number={numberOf(field.key)} value={values[field.key]} />
        ))}
        {extraDocuments.map(([key, value]) => (
          <DocumentCard key={key} label={titleOf(key)} value={value} />
        ))}
      </div>
      {extraValues.length ? (
        <div className="mt-4">
          <FieldGrid fields={[]} extras={extraValues} />
        </div>
      ) : null}
    </SectionCard>
  )
}

/** Tab 2: what the vendor makes, with what, and how it checks it. */
function ManufacturingQualityTab({ vendor }) {
  return (
    <div className="space-y-4">
      <ManufacturingTab value={vendor.manufacturing_capability} />
      <ListSectionTab sectionKey="machinery" icon={Wrench} value={vendor.machinery} empty="No machinery added." />
      <QualitySections vendor={vendor} />
    </div>
  )
}

/** Tab 3: the vendor's certificates and company documents. */
function CertificationsDocumentsTab({ vendor }) {
  return (
    <div className="space-y-4">
      <ListSectionTab
        sectionKey="technical_certifications"
        icon={Award}
        value={vendor.technical_certifications}
        empty="No certifications added."
      />
      <DocumentsTab vendor={vendor} />
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* The header                                                         */
/* ------------------------------------------------------------------ */

function ContactLine({ icon: Icon, label, children }) {
  if (isBlank(children)) return null
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5" title={label}>
      <Icon className="size-3.5 shrink-0 text-brand" aria-label={label} />
      <span className="truncate">{children}</span>
    </span>
  )
}

const initialsOf = (name) =>
  String(name || 'V')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('')

const nameOf = (vendor, details) =>
  [vendor?.vendor_company_name, details?.ledger_name, vendor?.email].find((value) => !isBlank(value)) ?? 'Vendor'

function Summary({ vendor, details }) {
  const name = String(nameOf(vendor, details))
  const id = getVendorId(vendor)
  const place = [vendor.city, vendor.state, vendor.country].filter((value) => !isBlank(value)).join(', ')
  const ledger = details?.ledger_name

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-brand-soft/40 p-4 sm:flex-row sm:items-center">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand text-base font-semibold text-brand-foreground">
        {initialsOf(name)}
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 text-base font-semibold break-words text-foreground">{name}</p>
          <VerifiedPill details={details} />
        </div>
        <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          {id !== null ? (
            <span className="inline-flex items-center gap-1">
              <Hash className="size-3" />
              Vendor ID {String(id)}
            </span>
          ) : null}
          {!isBlank(ledger) && ledger !== name ? <span>Ledger: {String(ledger)}</span> : null}
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground">
          <ContactLine icon={Mail} label="Email">
            {vendor.email}
          </ContactLine>
          <ContactLine icon={Phone} label="Contact Number">
            {vendor.contact}
          </ContactLine>
          <ContactLine icon={MessageCircle} label="WhatsApp">
            {vendor.whatsapp}
          </ContactLine>
          <ContactLine icon={MapPin} label="Location">
            {place}
          </ContactLine>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* The tab bar                                                        */
/* ------------------------------------------------------------------ */

/**
 * The three tabs, underlined - the look of Inventory Details' section bar
 * (InventoryDetails.jsx). One row: on a very narrow screen it scrolls
 * sideways inside itself rather than wrapping. The grey line under the row is
 * an inset shadow, not a border, so the active tab's underline can lie over it
 * without the -mb-px overlap that would give a scrolling row a vertical
 * scrollbar. Left / Right / Home / End move between tabs, as in any tab list.
 */
function ProfileTabs({ tabs, value, onChange }) {
  const handleKeyDown = (event) => {
    const index = tabs.findIndex((entry) => entry.value === value)
    const last = tabs.length - 1
    const next = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    onChange(tabs[next].value)
    document.getElementById(`vendor-details-tab-${tabs[next].value}`)?.focus()
  }

  return (
    <div
      role="tablist"
      aria-label="Vendor profile sections"
      onKeyDown={handleKeyDown}
      className="flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--color-border)] [scrollbar-width:thin]"
    >
      {tabs.map(({ value: key, label, icon: Icon }) => {
        const selected = key === value
        return (
          <button
            key={key}
            id={`vendor-details-tab-${key}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls="vendor-details-panel"
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(key)}
            className={cn(
              'flex shrink-0 cursor-pointer items-center gap-2 rounded-t-md border-b-2 px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors outline-none',
              'focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset',
              selected
                ? 'border-brand bg-brand-soft/60 text-brand dark:bg-brand/15'
                : 'border-transparent text-muted-foreground hover:bg-brand-soft/40 hover:text-brand dark:hover:bg-brand/10',
            )}
          >
            <Icon className="size-4" />
            {label}
          </button>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* The modal                                                          */
/* ------------------------------------------------------------------ */

export default function VendorDetailsModal({ vendor, companyId, onClose }) {
  const [tab, setTab] = useState('general')
  const details = vendorCompanyDetails(vendor, companyId)
  const rating = vendorRating(vendor, companyId)

  const tabs = [
    { value: 'general', label: 'General Information', icon: Building2 },
    { value: 'manufacturing', label: 'Manufacturing & Quality', icon: Factory },
    { value: 'certifications', label: 'Certifications & Documents', icon: Award },
  ]

  const renderTab = () => {
    switch (tab) {
      case 'manufacturing':
        return <ManufacturingQualityTab vendor={vendor} />
      case 'certifications':
        return <CertificationsDocumentsTab vendor={vendor} />
      default:
        return <GeneralTab vendor={vendor} details={details} rating={rating} />
    }
  }

  return (
    <Modal
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      size="xxl"
      // One height for every tab, so switching tabs does not make the box jump -
      // the screen's, up to 60rem, so a tall monitor does not get a mostly empty box.
      className="sm:h-[min(calc(100dvh-4rem),60rem)]"
      title="Vendor Profile"
      description={String(nameOf(vendor, details))}
      autoFocus={false}
      footer={
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="space-y-4 pr-1">
        <Summary vendor={vendor} details={details} />

        {/* Stays in view while a long tab scrolls under it. */}
        <div className="sticky top-0 z-10 bg-card">
          <ProfileTabs tabs={tabs} value={tab} onChange={setTab} />
        </div>

        <div
          id="vendor-details-panel"
          role="tabpanel"
          aria-labelledby={`vendor-details-tab-${tab}`}
          className="min-h-64"
        >
          {renderTab()}
        </div>
      </div>
    </Modal>
  )
}
