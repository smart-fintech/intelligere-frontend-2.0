/**
 * WHAT THE HELP DRAWER SAYS ON EACH SCREEN - the one file to edit.
 *
 * PLACEHOLDER CONTENT: the wording and steps below are demo text, and every
 * youtubeUrl is still empty. Replace them here as the real help arrives; no
 * component needs to change.
 *
 * Each topic is keyed by:
 *   - a product module's key in PRODUCT_MODULES ('Bank Statement', ...), or
 *   - one of the page keys in helpTopics.js ROUTE_TOPICS ('dashboard',
 *     'ledger-details', 'payment', ...).
 * Which screen shows which topic is decided in helpTopics.js, from the URL.
 *
 * A topic:
 *   title        optional. Product modules default to their name in
 *                PRODUCT_MODULES, so leave it out for them.
 *   description  a short introduction: what the screen is for
 *   steps        the step-by-step guide, in order. Each step:
 *                  title    the accordion's heading
 *                  summary  optional sentence under the heading when open
 *                  points   optional bullet points
 *                  icon     optional lucide icon (a numbered badge is always shown)
 *   youtubeUrl   the demo video (any youtube.com / youtu.be link). Empty =
 *                "Demo video coming soon".
 *
 * The dashboard topic may also have:
 *   highlights   [{ title, text, icon }] - the main things the app does
 *   showModules  true = list the user's modules, each opening its own help
 *
 * A screen with no topic here shows the drawer's empty state.
 */

import {
  BarChart3,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  FileUp,
  Link2,
  ListChecks,
  Plus,
  Printer,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  Wallet,
} from 'lucide-react'

export const HELP_TOPICS = {
  /* ---------------- The dashboard: help for the whole app ---------------- */
  dashboard: {
    title: 'Welcome to Intelligere',
    description:
      'Intelligere brings your invoices, bank statements, GST reconciliation, inventory and procurement into one place, and keeps them in step with Tally or the Intelligere ERP.',
    showModules: true,
    highlights: [
      { title: 'Automated data entry', text: 'Upload documents and statements; Intelligere reads them for you.', icon: Sparkles },
      { title: 'Tally & Intelligere ERP', text: 'Send vouchers, ledgers and masters to your ERP in a few clicks.', icon: Link2 },
      { title: 'GST ready', text: 'Compare your books with the GST portal and stay compliant.', icon: ShieldCheck },
      { title: 'Insights', text: 'Business health reports and the Copilot (ASK button) answer questions about your data.', icon: BarChart3 },
    ],
    steps: [
      {
        title: 'Getting started',
        summary: 'Set up the basics before you use the modules.',
        points: ['Add or select your company from the header.', 'Check your company, bank and ledger details from the bar at the top of the dashboard.'],
        icon: Building2,
      },
      {
        title: 'Navigate the modules',
        summary: 'Every module is a card on this page and a row in the left sidebar.',
        points: ['Click a card to open the module.', 'Hover a card to see what it does.'],
        icon: ListChecks,
      },
      {
        title: 'Work with your ERP',
        summary: 'Most modules end by sending entries to Tally or saving them in Intelligere.',
        points: ['Review the entries a module prepares.', 'Send them to your ERP when they look right.'],
        icon: Send,
      },
      {
        title: 'Get help any time',
        summary: 'This HELP button changes with the screen you are on.',
        points: ['Drag HELP or ASK to move them anywhere on the screen.', 'Use Report an Issue below if you are stuck.'],
        icon: CheckCircle2,
      },
    ],
    youtubeUrl: '',
  },

  /* ---------------- Dashboard detail pages ---------------- */
  'company-details': {
    title: 'Company Details',
    description: 'View and update the details of the company you are working in.',
    steps: [
      { title: 'Review company information', points: ['Check the name, address, GSTIN and contact details.'], icon: Building2 },
      { title: 'Update what has changed', points: ['Edit the fields and save your changes.'], icon: Settings2 },
    ],
    youtubeUrl: '',
  },
  'bank-details': {
    title: 'Bank Details',
    description: 'Keep the bank accounts of your company in one place, ready for statements, payments and cheques.',
    steps: [
      { title: 'Add a bank account', points: ['Enter the bank name, account number and IFSC.'], icon: Plus },
      { title: 'Review your accounts', points: ['Edit or remove accounts from the list.'], icon: ListChecks },
    ],
    youtubeUrl: '',
  },
  'ledger-details': {
    title: 'Ledger Details',
    description: 'Create and manage the ledgers (parties and accounts) of your company.',
    steps: [
      { title: 'Create a ledger', points: ['Fill in the ledger name, group and contact details.', 'Save it to Intelligere or send it to Tally.'], icon: Plus },
      { title: 'Import ledgers in bulk', points: ['Download the format, fill it in and upload it.'], icon: FileSpreadsheet },
      { title: 'Edit a ledger', points: ['Use Edit on a row to change its details.'], icon: Settings2 },
    ],
    youtubeUrl: '',
  },
  'inventory-details': {
    title: 'Inventory Details',
    description: 'Manage your products, stock and warehouses.',
    steps: [
      { title: 'Add products', points: ['Create products one by one or upload them in bulk.'], icon: Plus },
      { title: 'Manage stock', points: ['Track stock in each warehouse and record adjustments.'], icon: ClipboardCheck },
    ],
    youtubeUrl: '',
  },

  /* ---------------- Product modules (keys from PRODUCT_MODULES) ---------------- */
  'Bank Statement': {
    description: 'Upload your bank statements and turn each transaction into an accounting entry.',
    steps: [
      {
        title: 'Upload bank statement',
        points: ['Upload your bank statement using the supported file formats.', 'Select the appropriate bank account.'],
        icon: Upload,
      },
      {
        title: 'Review extracted data',
        points: ['Review the extracted transaction details.', 'Verify debit, credit and balance values.'],
        icon: Search,
      },
      {
        title: 'Map transactions',
        points: ['Review the ledger mapping.', 'Verify transaction categories and other details.'],
        icon: Link2,
      },
      {
        title: 'Complete the process',
        points: ['Review the final entries.', 'Save them or send them to your ERP.'],
        icon: CheckCircle2,
      },
    ],
    youtubeUrl: '',
  },
  'GST Compare': {
    description: 'Compare the GST data in your books with the data on the GST portal and find the differences.',
    steps: [
      { title: 'Choose the period', points: ['Select the return period you want to compare.'], icon: Settings2 },
      { title: 'Fetch portal data', points: ['Sign in to the GST portal when asked and fetch the return data.'], icon: FileUp },
      { title: 'Review differences', points: ['Check matched, mismatched and missing invoices.'], icon: Search },
    ],
    youtubeUrl: '',
  },
  'Sales Entries': {
    description: 'Upload your sales data and turn it into sales vouchers for your ERP.',
    steps: [
      { title: 'Upload sales data', points: ['Choose the view that matches your data and upload the file.'], icon: Upload },
      { title: 'Map ledgers', points: ['Map parties and sales ledgers, or let keyword mapping do it.'], icon: Link2 },
      { title: 'Send the entries', points: ['Review the rows and send them to your ERP.'], icon: Send },
    ],
    youtubeUrl: '',
  },
  'B2B/CNDN': {
    description: 'Prepare B2B invoices and credit / debit notes for your ERP.',
    steps: [
      { title: 'Upload the data', points: ['Upload the B2B or CNDN file.'], icon: Upload },
      { title: 'Map and review', points: ['Map ledgers and check each row.'], icon: Link2 },
      { title: 'Send the entries', points: ['Send the reviewed rows to your ERP.'], icon: Send },
    ],
    youtubeUrl: '',
  },
  'Amount Distribution': {
    description: 'Split an amount across invoices or ledgers in a few steps.',
    steps: [
      { title: 'Enter the amount', points: ['Enter the amount to distribute and choose how.'], icon: Wallet },
      { title: 'Review the split', points: ['Check the share of each invoice or ledger.'], icon: Search },
      { title: 'Save the entries', points: ['Save the result or send it to your ERP.'], icon: CheckCircle2 },
    ],
    youtubeUrl: '',
  },
  'Purchase Invoice': {
    description: 'Create purchase invoices, inbound challans and purchase orders - by hand or from an uploaded document.',
    steps: [
      { title: 'Choose the document type', points: ['Purchase invoice, inbound challan or purchase order.'], icon: ListChecks },
      { title: 'Enter or upload the details', points: ['Fill in the vendor and items, or upload the document to read it.'], icon: FileUp },
      { title: 'Review and save', points: ['Check the totals and taxes, then save or send it to your ERP.'], icon: CheckCircle2 },
    ],
    youtubeUrl: '',
  },
  'Sales Invoice': {
    description: 'Create sales invoices and other sales documents, then print, share or send them to your ERP.',
    steps: [
      { title: 'Choose the document', points: ['Pick the document type you want to create.'], icon: ListChecks },
      { title: 'Add the buyer and items', points: ['Select the buyer ledger and add products.'], icon: Plus },
      { title: 'Review taxes and totals', points: ['Check GST, discounts and the invoice total.'], icon: Search },
      { title: 'Save and share', points: ['Save the invoice, download the PDF or send it to your ERP.'], icon: Send },
    ],
    youtubeUrl: '',
  },
  DocuVault: {
    description: 'Store and organise your business documents securely in one place.',
    steps: [
      { title: 'Upload documents', points: ['Upload files into the right folder.'], icon: Upload },
      { title: 'Find documents', points: ['Search and filter to find a document quickly.'], icon: Search },
      { title: 'Download or share', points: ['Download a document whenever you need it.'], icon: FileUp },
    ],
    youtubeUrl: '',
  },
  'Payable Receivable': {
    description: 'Track what you owe and what you are owed, party by party.',
    steps: [
      { title: 'Choose a view', points: ['Switch between payables and receivables.'], icon: ListChecks },
      { title: 'Review outstanding amounts', points: ['Check bills, due dates and ageing.'], icon: Search },
      { title: 'Follow up', points: ['Use the details to plan payments and reminders.'], icon: Send },
    ],
    youtubeUrl: '',
  },
  'Business Health Indicators': {
    description: 'Key reports and indicators that show how your business is doing.',
    steps: [
      { title: 'Pick a report', points: ['Choose the indicator or report to view.'], icon: BarChart3 },
      { title: 'Read the insights', points: ['Compare periods and spot trends.'], icon: Search },
    ],
    youtubeUrl: '',
  },
  'Procurement Automation': {
    description: 'Run Technical Bids and Financial Bids with your vendors, from invitation to award.',
    steps: [
      { title: 'Create a bid', points: ['Add the items, vendors and bid timings.'], icon: Plus },
      { title: 'Invite vendors', points: ['Vendors receive an email and bid from the vendor portal.'], icon: Users },
      { title: 'Compare and award', points: ['Watch bids come in, compare them and close the bid.'], icon: BarChart3 },
    ],
    youtubeUrl: '',
  },
  'Journal Voucher': {
    description: 'Record journal vouchers, using templates for the entries you make often.',
    steps: [
      { title: 'Create a voucher', points: ['Choose the ledgers and enter debit and credit amounts.'], icon: Plus },
      { title: 'Use templates', points: ['Save repeated entries as a template and reuse them.'], icon: FileSpreadsheet },
      { title: 'Save and send', points: ['Save the voucher and send it to your ERP.'], icon: Send },
    ],
    youtubeUrl: '',
  },
  'Cheque Printing': {
    description: 'Print cheques on your bank\'s cheque leaves and post their vouchers.',
    steps: [
      { title: 'Choose the bank', points: ['Select the bank account and cheque layout.'], icon: Settings2 },
      { title: 'Enter cheque details', points: ['Payee, amount and date.'], icon: Plus },
      { title: 'Print', points: ['Preview the cheque and print it.'], icon: Printer },
    ],
    youtubeUrl: '',
  },

  /* ---------------- Account pages ---------------- */
  payment: {
    title: 'Payment',
    description: 'Choose a plan, recharge premium features and see your payment history.',
    steps: [
      { title: 'Choose a plan', points: ['Compare the plans and pick one.'], icon: ListChecks },
      { title: 'Pay securely', points: ['Complete the payment on the payment page.'], icon: Wallet },
    ],
    youtubeUrl: '',
  },
  'sub-user': {
    title: 'Create Sub User',
    description: 'Give team members their own sign-in, with only the modules and actions they need.',
    steps: [
      { title: 'Add the user', points: ['Enter their name, email and password.'], icon: Plus },
      { title: 'Set permissions', points: ['Choose the companies, modules and actions they may use.'], icon: ShieldCheck },
    ],
    youtubeUrl: '',
  },
  profile: {
    title: 'Profile',
    description: 'Your account details and preferences.',
    steps: [{ title: 'Update your details', points: ['Edit your profile and save the changes.'], icon: Settings2 }],
    youtubeUrl: '',
  },
  issue: {
    title: 'Report an Issue',
    description: 'Tell us about a problem and follow up on the tickets you raised.',
    steps: [
      { title: 'Describe the issue', points: ['Choose the module and describe what happened.'], icon: Plus },
      { title: 'Track your tickets', points: ['See the status of the issues you reported.'], icon: ListChecks },
    ],
    youtubeUrl: '',
  },
}
