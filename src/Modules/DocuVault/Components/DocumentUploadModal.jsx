import { useState } from 'react'
import { Upload } from 'lucide-react'

import { InlineAlert } from '@/Components/Common/DataList'
import { TextareaField } from '@/Components/Common/FormFields'
import { Modal } from '@/Components/Common/Modal'
import { Button } from '@/Components/ui/button'
import { toast } from '@/Library/toast'
import DocumentFilesField from '@/Modules/DocuVault/Components/DocumentFilesField'
import { refreshDocuVault } from '@/Modules/DocuVault/docuVault'
import { uploadDocument } from '@/Services/DocuVault/docuVaultService'

import { useModuleAction } from '@/Hooks/useModuleAccess'
/**
 * Upload - one description, any number of files picked or dropped.
 *
 * Each file is its own request, one after the other. The first failure stops the
 * rest: when storage runs out, every later file would only get the same answer.
 * What did not go stays in the list with the backend's message, ready to retry.
 * Once all have gone the form is emptied and stays open, ready for the next one.
 * The modal cannot be closed while files are going up.
 */
export default function DocumentUploadModal({ companyName, email, onClose }) {
  const createAction = useModuleAction('create')
  const [files, setFiles] = useState([])
  const [description, setDescription] = useState('')
  const [uploading, setUploading] = useState(0) // the file going up now, from 1; 0 when idle
  const [problem, setProblem] = useState(null)

  const handleFilesChange = (next) => {
    setFiles(next)
    setProblem(null)
  }

  const handleUpload = async () => {
    const note = description.trim()
    let sent = 0
    setProblem(null)

    try {
      for (const file of files) {
        setUploading(sent + 1)
        await uploadDocument({
          companyName,
          email,
          file,
          description: note,
          count: sent + 1,
          documentCount: files.length,
        })
        sent += 1
      }
      toast.success(sent === 1 ? 'Document uploaded successfully.' : `${sent} documents uploaded successfully.`)
      setFiles([])
      setDescription('')
    } catch (failure) {
      setFiles(files.slice(sent))
      setProblem(failure.message)
      toast.error(failure.message)
    } finally {
      setUploading(0)
      // Also after a refusal: a "storage full" answer is news to the figures on screen.
      refreshDocuVault(companyName, email)
    }
  }

  return (
    <Modal
      open
      onOpenChange={() => {
        if (!uploading) onClose()
      }}
      title="Upload Document"
      closeOnBackdropClick={!uploading}
      closeOnEsc={!uploading}
      showCloseButton={!uploading}
      footer={
        <>
          <Button type="button" variant="outline" disabled={Boolean(uploading)} onClick={onClose}>
            Close
          </Button>
          <Button type="button" icon={Upload} loading={Boolean(uploading)} disabled={files.length === 0 || !createAction.allowed} onClick={handleUpload}>
            {uploading ? `Uploading ${uploading} of ${files.length}` : 'Upload'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {problem ? <InlineAlert>{problem}</InlineAlert> : null}

        <TextareaField
          id="docuvault-description"
          label="Document Description"
          value={description}
          disabled={Boolean(uploading)}
          onChange={(event) => setDescription(event.target.value)}
        />

        <DocumentFilesField files={files} uploading={uploading} onChange={handleFilesChange} />
      </div>
    </Modal>
  )
}
